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
import { TYPE_META } from "@/lib/credential-labels";
import type { SecretPayload } from "@/lib/credential-types";
import { notifyError, notifySuccess } from "@/lib/errors";
import { downloadBase64 } from "@/lib/files";
import { atLeast } from "@/lib/permissions";
import {
  downloadAttachmentFn,
  listVersionsFn,
  restoreVersionFn,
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
    {secret.notes ? <CopyBlock label="Notes" value={secret.notes} /> : null}
    <p className="text-muted-foreground text-xs">
      Hidden again in a minute. This view was logged.
    </p>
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
  versions,
}: {
  onRestore: (id: number) => void;
  versions: Versions;
}) => (
  <div className="flex flex-col gap-2">
    <h3 className="text-xs font-medium">Previous versions</h3>
    {versions.length === 0 ? (
      <p className="text-muted-foreground text-xs">No earlier versions.</p>
    ) : (
      <Trace>
        {versions.map((v) => (
          <div className="flex items-center justify-between gap-2" key={v.id}>
            <TraceLine>
              <TraceIcon>
                <IconHistory />
              </TraceIcon>
              <TraceTitle>
                <LocalTime date={v.createdAt} />
              </TraceTitle>
              <TraceDescription>replaced</TraceDescription>
            </TraceLine>
            <Button onClick={() => onRestore(v.id)} size="xs" variant="ghost">
              Restore
            </Button>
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
          <VersionList onRestore={doRestore} versions={versions} />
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
