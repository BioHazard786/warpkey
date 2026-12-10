import {
  IconCursorText,
  IconFile,
  IconKey,
  IconLock,
  IconShieldLock,
  IconSparkles,
  IconTags,
  IconUser,
  IconWorld,
  IconX,
} from "@tabler/icons-react";
import { useForm } from "@tanstack/react-form";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { z } from "zod";

import { TextAreaField, TextField } from "@/components/form-fields";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroupButton } from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { SECRET_LABELS, TYPE_ITEMS, TYPE_META } from "@/lib/credential-labels";
import {
  base64Bytes,
  CREDENTIAL_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
} from "@/lib/credential-types";
import type {
  CredentialInput,
  CredentialType,
  SecretPayload,
} from "@/lib/credential-types";
import { notifyError, notifySuccess } from "@/lib/errors";
import { fileToBase64 } from "@/lib/files";
import { generatePassword } from "@/lib/generate-password";
import {
  createCredentialFn,
  revealCredentialFn,
  updateCredentialFn,
} from "@/server/functions/vault";

import { SshKeygenButton } from "./ssh-keygen-button";
import type { CredentialMeta } from "./types";

type Attachments = NonNullable<SecretPayload["attachments"]>;

interface Props {
  credential?: CredentialMeta;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  open: boolean;
  projectId: string;
}

interface FormProps extends Partial<
  Pick<Props, "onOpenChange" | "onSaved" | "projectId">
> {
  credential?: CredentialMeta;
  /** A client answering a secret request: no tags or rotation, and the caller saves. */
  client?: {
    defaults: { title: string; type: CredentialType };
    submit: (input: CredentialInput) => Promise<void>;
  };
  initialSecret: SecretPayload;
}

const submitLabel = (credential: unknown, client: unknown) => {
  if (client) {
    return "Send securely";
  }
  return credential ? "Save changes" : "Create credential";
};

const PUBLIC_KEY_LABEL = "Public key";

/** A newly generated key replaces any public key saved before it. */
const withPublicKey = (
  fields: SecretPayload["fields"],
  publicKey: string | null
) =>
  publicKey
    ? [
        ...(fields ?? []).filter((f) => f.label !== PUBLIC_KEY_LABEL),
        { label: PUBLIC_KEY_LABEL, value: publicKey },
      ]
    : fields;

const toDateInput = (d: Date | string | null | undefined) =>
  d ? new Date(d).toISOString().slice(0, 10) : "";

const AttachmentsField = ({
  attachments,
  setAttachments,
}: {
  attachments: Attachments;
  setAttachments: Dispatch<SetStateAction<Attachments>>;
}) => {
  const addFiles = async (files: FileList | null) => {
    const next = [...attachments];
    for (const file of files ?? []) {
      if (next.length >= MAX_ATTACHMENTS) {
        notifyError(
          new Error(`At most ${MAX_ATTACHMENTS} files per credential.`)
        );
        break;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        notifyError(
          new Error(`${file.name} is over ${MAX_ATTACHMENT_BYTES / 1024}KB.`)
        );
        continue;
      }
      // oxlint-disable-next-line no-await-in-loop, react-doctor/async-await-in-loop -- files are tiny and few
      const data = await fileToBase64(file);
      next.push({
        data,
        mime: file.type || "application/octet-stream",
        name: file.name,
      });
    }
    setAttachments(next);
  };

  return (
    <Field>
      <FieldLabel htmlFor="files">Files</FieldLabel>
      <Input
        id="files"
        multiple
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = "";
        }}
        type="file"
      />
      {attachments.length > 0 ? (
        <AttachmentGroup>
          {attachments.map((file, i) => (
            // oxlint-disable-next-line react-doctor/no-array-index-as-key -- attachments have no id; names can repeat
            <Attachment key={`${file.name}-${i}`}>
              <AttachmentMedia>
                <IconFile />
              </AttachmentMedia>
              <AttachmentContent>
                <AttachmentTitle>{file.name}</AttachmentTitle>
                <AttachmentDescription>
                  {Math.ceil(base64Bytes(file.data) / 1024)} KB
                </AttachmentDescription>
              </AttachmentContent>
              <AttachmentActions>
                <AttachmentAction
                  aria-label={`Remove ${file.name}`}
                  onClick={() =>
                    setAttachments((a) => a.filter((_, idx) => idx !== i))
                  }
                >
                  <IconX />
                </AttachmentAction>
              </AttachmentActions>
            </Attachment>
          ))}
        </AttachmentGroup>
      ) : null}
    </Field>
  );
};

const secretDefaults = (secret: SecretPayload) => ({
  apiKey: secret.apiKey ?? "",
  env: secret.env ?? "",
  notes: secret.notes ?? "",
  password: secret.password ?? "",
  privateKey: secret.privateKey ?? "",
  totpSecret: secret.totpSecret ?? "",
});

const formDefaults = ({
  client,
  credential,
  initialSecret,
}: Pick<FormProps, "client" | "credential" | "initialSecret">) => ({
  ...secretDefaults(initialSecret),
  rotateBy: toDateInput(credential?.rotateBy),
  tags: (credential?.tags ?? []).join(", "),
  title: credential?.title ?? client?.defaults.title ?? "",
  type: credential?.type ?? client?.defaults.type ?? "login",
  url: credential?.url ?? "",
  username: credential?.username ?? "",
});

export const CredentialForm = ({
  client,
  credential,
  initialSecret,
  onOpenChange,
  onSaved,
  projectId,
}: FormProps) => {
  const create = useServerFn(createCredentialFn);
  const update = useServerFn(updateCredentialFn);
  // Set when a key is generated here; saved as the "Public key" field.
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<Attachments>(
    initialSecret.attachments ?? []
  );

  const form = useForm({
    defaultValues: formDefaults({ client, credential, initialSecret }),
    onSubmit: async ({ value: v }) => {
      const input = {
        rotateBy: v.rotateBy ? new Date(v.rotateBy) : null,
        secret: {
          apiKey: v.apiKey || undefined,
          attachments: attachments.length > 0 ? attachments : undefined,
          env: v.env || undefined,
          // The form can't edit custom fields, but saving must not drop them.
          fields: withPublicKey(initialSecret.fields, publicKey),
          notes: v.notes || undefined,
          password: v.password || undefined,
          privateKey: v.privateKey || undefined,
          totpSecret: v.totpSecret || undefined,
        },
        tags: v.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        title: v.title,
        type: v.type,
        url: v.url,
        username: v.username,
      };
      if (client) {
        await client.submit(input);
        return;
      }
      try {
        await (credential
          ? update({ data: { credentialId: credential.id, patch: input } })
          : create({ data: { input, projectId: projectId ?? "" } }));
        notifySuccess(credential ? "Credential updated" : "Credential created");
        onSaved?.();
        onOpenChange?.(false);
      } catch (error) {
        notifyError(error);
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-4 overflow-y-auto p-4"
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
    >
      <FieldGroup>
        <form.Field name="type">
          {(field) => (
            <Field>
              <FieldLabel>Type</FieldLabel>
              <Select
                items={TYPE_ITEMS}
                onValueChange={(value) => {
                  if (CREDENTIAL_TYPES.includes(value as CredentialType)) {
                    field.handleChange(value as CredentialType);
                  }
                }}
                value={field.state.value}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {TYPE_ITEMS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
        </form.Field>
        <form.Field
          name="title"
          validators={{ onBlur: z.string().trim().min(1) }}
        >
          {(field) => (
            <TextField field={field} icon={<IconCursorText />} label="Title" />
          )}
        </form.Field>

        <form.Subscribe selector={(s) => s.values.type}>
          {(type) => {
            const meta = TYPE_META[type];
            return (
              <>
                {meta.plain.includes("url") ? (
                  <form.Field name="url">
                    {(field) => (
                      <TextField
                        field={field}
                        icon={<IconWorld />}
                        label={meta.urlLabel}
                      />
                    )}
                  </form.Field>
                ) : null}
                {meta.plain.includes("username") ? (
                  <form.Field name="username">
                    {(field) => (
                      <TextField
                        field={field}
                        icon={<IconUser />}
                        label="Username"
                      />
                    )}
                  </form.Field>
                ) : null}
                {meta.secrets.includes("password") ? (
                  <form.Field name="password">
                    {(field) => (
                      <TextField
                        autoComplete="off"
                        field={field}
                        icon={<IconLock />}
                        label={SECRET_LABELS.password}
                        trailing={
                          <InputGroupButton
                            aria-label="Generate password"
                            onClick={() =>
                              field.handleChange(generatePassword())
                            }
                            size="icon-xs"
                          >
                            <IconSparkles />
                          </InputGroupButton>
                        }
                      />
                    )}
                  </form.Field>
                ) : null}
                {meta.secrets.includes("totpSecret") ? (
                  <form.Field name="totpSecret">
                    {(field) => (
                      <TextField
                        autoComplete="off"
                        description="Base32 secret or an otpauth:// link."
                        field={field}
                        icon={<IconShieldLock />}
                        label={SECRET_LABELS.totpSecret}
                      />
                    )}
                  </form.Field>
                ) : null}
                {meta.secrets.includes("apiKey") ? (
                  <form.Field name="apiKey">
                    {(field) => (
                      <TextField
                        autoComplete="off"
                        field={field}
                        icon={<IconKey />}
                        label={SECRET_LABELS.apiKey}
                      />
                    )}
                  </form.Field>
                ) : null}
                {meta.secrets.includes("privateKey") ? (
                  <form.Field name="privateKey">
                    {(field) => (
                      <>
                        <TextAreaField
                          className="min-h-28"
                          field={field}
                          label={SECRET_LABELS.privateKey}
                        />
                        <form.Subscribe selector={(st) => st.values.title}>
                          {(title) => (
                            <SshKeygenButton
                              comment={title.trim().replaceAll(/\s+/gu, "-")}
                              onKey={(pair) => {
                                field.handleChange(pair.privateKey);
                                setPublicKey(pair.publicKey);
                              }}
                              publicKey={publicKey}
                            />
                          )}
                        </form.Subscribe>
                      </>
                    )}
                  </form.Field>
                ) : null}
                {meta.secrets.includes("env") ? (
                  <form.Field name="env">
                    {(field) => (
                      <TextAreaField
                        className="min-h-32"
                        description="Paste KEY=value lines."
                        field={field}
                        label={SECRET_LABELS.env}
                      />
                    )}
                  </form.Field>
                ) : null}
              </>
            );
          }}
        </form.Subscribe>

        <form.Field name="notes">
          {(field) => <TextAreaField field={field} label="Notes" />}
        </form.Field>
        {client ? null : (
          <>
            <form.Field name="tags">
              {(field) => (
                <TextField
                  description="Comma-separated, e.g. wordpress, production"
                  field={field}
                  icon={<IconTags />}
                  label="Tags"
                />
              )}
            </form.Field>
            <form.Field name="rotateBy">
              {(field) => (
                <TextField
                  description="Flag this credential for rotation after this date."
                  field={field}
                  label="Rotate by"
                  type="date"
                />
              )}
            </form.Field>
          </>
        )}

        <AttachmentsField
          attachments={attachments}
          setAttachments={setAttachments}
        />

        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Button disabled={submitting} type="submit">
              {submitting ? <Spinner data-icon="inline-start" /> : null}
              {submitLabel(credential, client)}
            </Button>
          )}
        </form.Subscribe>
      </FieldGroup>
    </form>
  );
};

/** Loads the existing secrets (audited) so the edit form can be prefilled. */
const EditLoader = (
  props: Omit<Props, "open"> & { credential: CredentialMeta }
) => {
  const reveal = useServerFn(revealCredentialFn);
  const { credential, onOpenChange } = props;
  const [initial, setInitial] = useState<SecretPayload | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const secret = await reveal({ data: { credentialId: credential.id } });
        if (!cancelled) {
          setInitial(secret);
        }
      } catch (error) {
        notifyError(error);
        onOpenChange(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [credential.id, onOpenChange, reveal]);

  return initial ? (
    <CredentialForm {...props} initialSecret={initial} />
  ) : (
    <div className="flex justify-center p-8">
      <Spinner />
    </div>
  );
};

/** Create/edit sheet. The body only mounts while open, so state resets each time. */
export const CredentialFormSheet = ({ open, ...props }: Props) => (
  <Sheet onOpenChange={props.onOpenChange} open={open}>
    <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
      <SheetHeader>
        <SheetTitle>
          {props.credential ? "Edit credential" : "New credential"}
        </SheetTitle>
        <SheetDescription>
          Secrets are encrypted before they&apos;re stored.
        </SheetDescription>
      </SheetHeader>
      {open && props.credential ? (
        <EditLoader {...props} credential={props.credential} />
      ) : null}
      {open && !props.credential ? (
        <CredentialForm {...props} initialSecret={{}} />
      ) : null}
    </SheetContent>
  </Sheet>
);
