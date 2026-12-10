import {
  IconDownload,
  IconFile,
  IconHistory,
  IconKey,
} from "@tabler/icons-react";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";

import { CopyBlock } from "@/components/copy-block";
import { LocalTime } from "@/components/local-time";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import {
  Trace,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { SECRET_LABELS, TYPE_META } from "@/lib/credential-labels";
import type { SecretPayload } from "@/lib/credential-types";
import { notifyError, notifySuccess } from "@/lib/errors";
import { downloadBase64 } from "@/lib/files";
import { atLeast } from "@/lib/permissions";
import {
  downloadAttachmentFn,
  listVersionsFn,
  restoreVersionFn,
  revealVersionFn,
  revealCredentialFn,
} from "@/server/functions/vault";

import { SecretRow } from "./secret-row";
import { TotpCode } from "./totp-code";
import type { CredentialMeta } from "./types";

/** Revealed secrets are dropped from memory after this long. */
const REVEAL_TTL_MS = 60_000;

interface Props {
  credential: CredentialMeta | null;
  onChanged: () => void;
  onOpenChange: (open: boolean) => void;
}

type Versions = Awaited<ReturnType<typeof listVersionsFn>>;

const SECRET_FIELDS = [
  "password",
  "apiKey",
  "totpSecret",
  "privateKey",
  "env",
] as const;

const CHANGE_LABELS: Record<string, string> = {
  ...SECRET_LABELS,
  attachments: "files",
  fields: "custom fields",
  notes: "notes",
};

const describeChange = (fields: string[] | null) =>
  fields && fields.length > 0
    ? `changed ${fields.map((f) => (CHANGE_LABELS[f] ?? f).toLowerCase()).join(", ")}`
    : "replaced";

const CustomFields = ({ fields }: { fields: SecretPayload["fields"] }) =>
  (fields ?? []).map((f, i) =>
    f.value.includes("\n") || f.value.length > 80 ? (
      // oxlint-disable-next-line react-doctor/no-array-index-as-key -- labels can repeat
      <CopyBlock key={`${f.label}-${i}`} label={f.label} value={f.value} />
    ) : (
      // oxlint-disable-next-line react-doctor/no-array-index-as-key -- labels can repeat
      <SecretRow key={`${f.label}-${i}`} label={f.label} value={f.value} />
    )
  );

const RevealedSecrets = ({
  credentialId,
  secret,
}: {
  credentialId: string;
  secret: SecretPayload;
}) => (
  <div className="flex flex-col gap-4">
    {secret.password ? (
      <SecretRow label="Password" value={secret.password} />
    ) : null}
    {secret.totpSecret ? <TotpCode credentialId={credentialId} /> : null}
    {secret.apiKey ? <SecretRow label="API key" value={secret.apiKey} /> : null}
    {secret.privateKey ? (
      <CopyBlock label="Private key" value={secret.privateKey} />
    ) : null}
    {secret.env ? <CopyBlock label="Environment" value={secret.env} /> : null}
    <CustomFields fields={secret.fields} />
    {secret.notes ? <CopyBlock label="Notes" value={secret.notes} /> : null}
    <p className="text-muted-foreground text-xs">
      Hidden again in a minute. This view was logged.
    </p>
  </div>
);

/** An earlier version, read-only: its 2FA seed is shown as text, not a live code. */
const VersionSecrets = ({ secret }: { secret: SecretPayload }) => (
  <div className="bg-muted/40 flex flex-col gap-3 rounded-lg border p-3">
    {SECRET_FIELDS.map((field) =>
      secret[field] ? (
        <SecretRow
          key={field}
          label={SECRET_LABELS[field]}
          value={secret[field]}
        />
      ) : null
    )}
    <CustomFields fields={secret.fields} />
    {secret.notes ? <CopyBlock label="Notes" value={secret.notes} /> : null}
  </div>
);

const AttachmentList = ({
  credential,
  onDownload,
}: {
  credential: CredentialMeta;
  onDownload: (index: number) => void;
}) => (
  <div className="flex flex-col gap-2">
    {credential.attachments.map((file, index) => (
      // oxlint-disable-next-line react-doctor/no-array-index-as-key -- attachments have no id; names can repeat
      <Attachment className="w-full" key={`${file.name}-${index}`}>
        <AttachmentMedia>
          <IconFile />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>{file.name}</AttachmentTitle>
          <AttachmentDescription>
            {Math.ceil(file.size / 1024)} KB
          </AttachmentDescription>
        </AttachmentContent>
        <AttachmentActions>
          <AttachmentAction
            aria-label={`Download ${file.name}`}
            onClick={() => onDownload(index)}
          >
            <IconDownload />
          </AttachmentAction>
        </AttachmentActions>
      </Attachment>
    ))}
  </div>
);

const VersionList = ({
  onRestore,
  onView,
  peek,
  versions,
}: {
  onRestore: (id: number) => void;
  onView: (id: number) => void;
  peek: { id: number; secret: SecretPayload } | null;
  versions: Versions;
}) => (
  <div className="flex flex-col gap-2">
    <h3 className="text-xs font-medium">Previous versions</h3>
    {versions.length === 0 ? (
      <p className="text-muted-foreground text-xs">No earlier versions.</p>
    ) : (
      <Trace>
        {versions.map((v) => (
          <div className="flex flex-col gap-2" key={v.id}>
            <div className="flex items-center justify-between gap-2">
              <TraceLine>
                <TraceIcon>
                  <IconHistory />
                </TraceIcon>
                <TraceTitle>
                  <LocalTime date={v.createdAt} />
                </TraceTitle>
                <TraceDescription>
                  {describeChange(v.changedFields)}
                </TraceDescription>
              </TraceLine>
              <div className="flex shrink-0 gap-1">
                <Button onClick={() => onView(v.id)} size="xs" variant="ghost">
                  View
                </Button>
                <Button
                  onClick={() => onRestore(v.id)}
                  size="xs"
                  variant="ghost"
                >
                  Restore
                </Button>
              </div>
            </div>
            {peek?.id === v.id ? <VersionSecrets secret={peek.secret} /> : null}
          </div>
        ))}
      </Trace>
    )}
  </div>
);

const attempt = async (action: () => Promise<void>) => {
  try {
    await action();
  } catch (error) {
    notifyError(error);
  }
};

/** Remounted per credential (via key), so revealed state never leaks across rows. */
const SheetBody = ({
  credential,
  onChanged,
}: Omit<Props, "credential" | "onOpenChange"> & {
  credential: CredentialMeta;
}) => {
  const reveal = useServerFn(revealCredentialFn);
  const download = useServerFn(downloadAttachmentFn);
  const loadVersions = useServerFn(listVersionsFn);
  const restore = useServerFn(restoreVersionFn);
  const revealVersion = useServerFn(revealVersionFn);
  const [peek, setPeek] = useState<{
    id: number;
    secret: SecretPayload;
  } | null>(null);

  // An old secret is still a secret: hide it again like the current one.
  useEffect(() => {
    if (!peek) {
      return;
    }
    const timer = setTimeout(() => setPeek(null), REVEAL_TTL_MS);
    return () => clearTimeout(timer);
  }, [peek]);

  const doView = (versionId: number) =>
    attempt(async () => {
      if (peek?.id === versionId) {
        setPeek(null);
        return;
      }
      setPeek({
        id: versionId,
        secret: await revealVersion({ data: { versionId } }),
      });
    });

  const [secret, setSecret] = useState<SecretPayload | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [versions, setVersions] = useState<Versions | null>(null);

  // Never keep a revealed secret around: drop it after a minute.
  useEffect(() => {
    if (!secret) {
      return;
    }
    const timer = setTimeout(() => setSecret(null), REVEAL_TTL_MS);
    return () => clearTimeout(timer);
  }, [secret]);

  const meta = TYPE_META[credential.type];
  const canEdit = atLeast(credential.permission, "editor");

  // Editors see earlier versions right away.
  useEffect(() => {
    if (!canEdit) {
      return;
    }
    attempt(async () => {
      setVersions(
        await loadVersions({ data: { credentialId: credential.id } })
      );
    });
  }, [canEdit, credential.id, loadVersions]);

  const doReveal = async () => {
    setRevealing(true);
    await attempt(async () => {
      setSecret(await reveal({ data: { credentialId: credential.id } }));
    });
    setRevealing(false);
  };

  const doDownload = (index: number) =>
    attempt(async () => {
      const file = await download({
        data: { credentialId: credential.id, index },
      });
      downloadBase64(file.name, file.mime, file.data);
    });

  const doRestore = (versionId: number) =>
    attempt(async () => {
      await restore({ data: { versionId } });
      notifySuccess("Version restored");
      setSecret(null);
      setPeek(null);
      setVersions(
        await loadVersions({ data: { credentialId: credential.id } })
      );
      onChanged();
    });

  return (
    <>
      <SheetHeader>
        <SheetTitle>{credential.title}</SheetTitle>
        <SheetDescription>
          {meta.label} · updated <LocalTime date={credential.updatedAt} />
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-4 px-4">
        {credential.needsRotation ? (
          <Marker>
            <MarkerIcon>
              <IconKey />
            </MarkerIcon>
            <MarkerContent>Needs rotation</MarkerContent>
          </Marker>
        ) : null}
        {credential.rotateBy ? (
          <p className="text-muted-foreground text-xs">
            Rotate by <LocalTime date={credential.rotateBy} dateOnly />
          </p>
        ) : null}
        {credential.url ? (
          <SecretRow
            label={meta.urlLabel}
            masked={false}
            value={credential.url}
          />
        ) : null}
        {credential.username ? (
          <SecretRow
            label="Username"
            masked={false}
            value={credential.username}
          />
        ) : null}
        {credential.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {credential.tags.map((tag) => (
              <Badge key={tag} variant="outline">
                {tag}
              </Badge>
            ))}
          </div>
        ) : null}

        {secret ? (
          <RevealedSecrets credentialId={credential.id} secret={secret} />
        ) : (
          <Button disabled={revealing} onClick={doReveal} variant="outline">
            {revealing ? <Spinner data-icon="inline-start" /> : null}
            Reveal secrets
          </Button>
        )}

        {credential.attachments.length > 0 ? (
          <AttachmentList credential={credential} onDownload={doDownload} />
        ) : null}
        {versions ? (
          <VersionList
            onRestore={doRestore}
            onView={doView}
            peek={peek}
            versions={versions}
          />
        ) : null}
      </div>
    </>
  );
};

export const CredentialSheet = ({
  credential,
  onChanged,
  onOpenChange,
}: Props) => (
  <Sheet onOpenChange={onOpenChange} open={credential !== null}>
    <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
      {credential ? (
        <SheetBody
          credential={credential}
          key={credential.id}
          onChanged={onChanged}
        />
      ) : null}
    </SheetContent>
  </Sheet>
);
