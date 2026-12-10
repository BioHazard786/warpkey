import {
  IconChevronDown,
  IconMoodEmpty,
  IconMoodSilence,
  IconPlus,
} from "@tabler/icons-react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { CredentialActions } from "@/components/credentials/credential-actions";
import { CredentialFormSheet } from "@/components/credentials/credential-form";
import { CredentialSheet } from "@/components/credentials/credential-sheet";
import { DeleteCredentialDialog } from "@/components/credentials/delete-credential-dialog";
import { ImportDialog } from "@/components/credentials/import-dialog";
import { ShareDialog } from "@/components/credentials/share-dialog";
import type { CredentialMeta } from "@/components/credentials/types";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { AccessTab } from "@/components/projects/access-tab";
import { ActivityFeed } from "@/components/projects/activity-feed";
import { HandoverDialog } from "@/components/projects/handover-dialog";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { RequestDialog } from "@/components/projects/request-dialog";
import { SshConfigDialog } from "@/components/projects/ssh-config-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TYPE_META } from "@/lib/credential-labels";
import { notifyError, notifySuccess } from "@/lib/errors";
import { atLeast } from "@/lib/permissions";
import { hasRole } from "@/lib/roles";
import { hasSshTargets } from "@/lib/ssh-config";
import {
  archiveProjectFn,
  auditLogFn,
  getProjectFn,
  projectAccessFn,
  updateProjectFn,
} from "@/server/functions/vault";

type Project = Awaited<ReturnType<typeof getProjectFn>>["project"];

const ProjectHeader = ({
  canAdd,
  isManager,
  onAdd,
  onEdit,
  onHandover,
  onImport,
  onRequest,
  onSshConfig,
  onToggleArchive,
  project,
  sshAvailable,
}: {
  canAdd: boolean;
  isManager: boolean;
  onAdd: () => void;
  onEdit: () => void;
  onHandover: () => void;
  onImport: () => void;
  onRequest: () => void;
  onSshConfig: () => void;
  onToggleArchive: () => void;
  project: Pick<Project, "archivedAt" | "clientName" | "description" | "name">;
  /** The project has servers or SSH keys. */
  sshAvailable: boolean;
}) => (
  <PageHeader
    actions={
      isManager || canAdd || sshAvailable ? (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" />}>
              More
              <IconChevronDown data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-60">
              {canAdd ? (
                <DropdownMenuGroup>
                  <DropdownMenuItem onClick={onRequest}>
                    Request a secret from the client
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onImport}>
                    Import CSV
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              ) : null}
              {sshAvailable ? (
                <DropdownMenuGroup>
                  <DropdownMenuItem onClick={onSshConfig}>
                    SSH config
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              ) : null}
              {isManager ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={onEdit}>
                      Edit project
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={onHandover}>
                      Hand over to client
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={onToggleArchive}>
                      {project.archivedAt ? "Restore" : "Archive"}
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          {canAdd ? (
            <Button onClick={() => onAdd()}>
              <IconPlus data-icon="inline-start" />
              Add credential
            </Button>
          ) : null}
        </>
      ) : null
    }
    description={
      <>
        {project.clientName ?? project.description ?? "No client set"}
        {project.archivedAt ? (
          <Badge className="ml-2" variant="secondary">
            Archived
          </Badge>
        ) : null}
      </>
    }
    title={project.name}
  />
);

type Tool = "handover" | "request" | "ssh";

/** The project-wide dialogs, each mounted only while open so it starts fresh. */
const ToolDialog = ({
  credentials,
  onClose,
  onDone,
  project,
  tool,
}: {
  credentials: CredentialMeta[];
  onClose: () => void;
  onDone: () => void;
  project: Project;
  tool: Tool | null;
}) => {
  const onOpenChange = (open: boolean) => !open && onClose();
  if (tool === "ssh") {
    return (
      <SshConfigDialog credentials={credentials} onOpenChange={onOpenChange} />
    );
  }
  if (tool === "handover") {
    return (
      <HandoverDialog
        credentials={credentials}
        onDone={onDone}
        onOpenChange={onOpenChange}
        project={project}
      />
    );
  }
  if (tool === "request") {
    return <RequestDialog onOpenChange={onOpenChange} projectId={project.id} />;
  }
  return null;
};

const TABS = ["credentials", "access", "activity"] as const;
type Tab = (typeof TABS)[number];

const ProjectPage = () => {
  const { access, activity, credentials, project } = Route.useLoaderData();
  const { credential: selectedId = null, tab = "credentials" } =
    Route.useSearch();
  const { user } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const archive = useServerFn(archiveProjectFn);
  const update = useServerFn(updateProjectFn);
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [tool, setTool] = useState<Tool | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CredentialMeta | undefined>();
  const [sharing, setSharing] = useState<CredentialMeta | null>(null);
  const [deleting, setDeleting] = useState<CredentialMeta | null>(null);
  // The open credential lives in the URL so the ⌘K palette can deep-link to it.
  const setSelectedId = (id: string | null) =>
    navigate({ search: (prev) => ({ ...prev, credential: id ?? undefined }) });

  const selected = credentials.find((c) => c.id === selectedId) ?? null;
  const canAdd = atLeast(project.permission, "editor");
  const isManager = project.permission === "manager";
  const isAdmin = hasRole(user.role, "admin");
  const refresh = () => router.invalidate();

  const toggleArchive = async () => {
    try {
      await archive({
        data: { archived: !project.archivedAt, projectId: project.id },
      });
      notifySuccess(
        project.archivedAt ? "Project restored" : "Project archived"
      );
      await refresh();
    } catch (error) {
      notifyError(error);
    }
  };

  const openForm = (credential?: CredentialMeta) => {
    setEditing(credential);
    setFormOpen(true);
  };

  return (
    <div className="flex flex-col">
      <ProjectHeader
        canAdd={canAdd}
        isManager={isManager}
        onAdd={() => openForm()}
        onEdit={() => setRenaming(true)}
        onHandover={() => setTool("handover")}
        onImport={() => setImporting(true)}
        onRequest={() => setTool("request")}
        onSshConfig={() => setTool("ssh")}
        onToggleArchive={toggleArchive}
        project={project}
        sshAvailable={hasSshTargets(credentials)}
      />

      <Tabs
        onValueChange={(value) => navigate({ search: { tab: value as Tab } })}
        value={tab}
      >
        <TabsList>
          <TabsTrigger value="credentials">Credentials</TabsTrigger>
          {isManager ? <TabsTrigger value="access">Access</TabsTrigger> : null}
          {isAdmin ? (
            <TabsTrigger value="activity">Activity</TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="credentials">
          {credentials.length === 0 ? (
            <Empty variant="outline">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <IconMoodEmpty />
                </EmptyMedia>
                <EmptyTitle>No credentials yet</EmptyTitle>
                <EmptyDescription>
                  Logins, API keys, SSH keys and notes for this project live
                  here.
                </EmptyDescription>
              </EmptyHeader>
              {canAdd ? (
                <EmptyContent>
                  <Button onClick={() => openForm()}>
                    <IconPlus data-icon="inline-start" />
                    Add credential
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          ) : (
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead className="hidden sm:table-cell">Type</TableHead>
                    <TableHead className="hidden md:table-cell">
                      Username
                    </TableHead>
                    <TableHead className="hidden md:table-cell">Tags</TableHead>
                    <TableHead className="w-10">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {credentials.map((c) => (
                    <TableRow
                      className="cursor-pointer"
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                    >
                      <TableCell>
                        <span className="font-medium">{c.title}</span>
                        {/* The Type column is hidden on phones, so show it here instead. */}
                        <span className="text-muted-foreground block sm:hidden">
                          {TYPE_META[c.type].label}
                        </span>
                        {c.needsRotation ? (
                          <Badge className="ml-2" variant="destructive">
                            rotate
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {TYPE_META[c.type].label}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <span className="text-muted-foreground">
                          {c.username ?? ""}
                        </span>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <div className="flex flex-wrap gap-1">
                          {c.tags.map((t) => (
                            <Badge key={t} variant="outline">
                              {t}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      {/* Menu and dialogs are portaled but still bubble clicks to the row. */}
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <CredentialActions
                          credential={c}
                          onDelete={setDeleting}
                          onEdit={openForm}
                          onShare={setSharing}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {isManager ? (
          <TabsContent value="access">
            {access ? (
              <AccessTab
                credentials={credentials}
                data={access}
                projectId={project.id}
              />
            ) : null}
          </TabsContent>
        ) : null}

        {isAdmin ? (
          <TabsContent value="activity">
            {activity && activity.length > 0 ? (
              <ActivityFeed events={activity} />
            ) : (
              <EmptyState
                description="Views, edits and shares of this project's credentials will show up here."
                icon={<IconMoodSilence />}
                title="No activity yet"
              />
            )}
          </TabsContent>
        ) : null}
      </Tabs>

      {importing ? (
        <ImportDialog
          onImported={refresh}
          onOpenChange={setImporting}
          projectId={project.id}
        />
      ) : null}
      <ToolDialog
        credentials={credentials}
        onClose={() => setTool(null)}
        onDone={refresh}
        project={project}
        tool={tool}
      />
      {/* Mounted only while open, so it starts from the saved values. */}
      {renaming ? (
        <ProjectDialog
          description="Projects with the same client are listed together."
          initial={{
            clientName: project.clientName ?? "",
            description: project.description ?? "",
            name: project.name,
          }}
          onOpenChange={setRenaming}
          onSave={async (values) => {
            await update({ data: { ...values, projectId: project.id } });
            await refresh();
          }}
          open
          submitLabel="Save"
          title="Edit project"
        />
      ) : null}
      <CredentialSheet
        credential={selected}
        onChanged={refresh}
        onOpenChange={(open) => !open && setSelectedId(null)}
      />
      {sharing ? (
        <ShareDialog
          credential={sharing}
          onOpenChange={(open) => !open && setSharing(null)}
          open
        />
      ) : null}
      <DeleteCredentialDialog
        credential={deleting}
        onDeleted={refresh}
        onOpenChange={(open) => !open && setDeleting(null)}
      />
      <CredentialFormSheet
        credential={editing}
        onOpenChange={setFormOpen}
        onSaved={refresh}
        open={formOpen}
        projectId={project.id}
      />
    </div>
  );
};

export const Route = createFileRoute("/_app/projects/$projectId")({
  validateSearch: (
    search: Record<string, unknown>
  ): { credential?: string; tab?: Tab } => ({
    credential:
      typeof search.credential === "string" ? search.credential : undefined,
    tab: TABS.find((t) => t === search.tab),
  }),
  loaderDeps: ({ search }) => ({ tab: search.tab ?? "credentials" }),
  loader: async ({ deps, params }) => {
    const data = { projectId: params.projectId };
    // One round trip: the tab's data loads alongside the project. Access is
    // manager-only, so a rejection just means "no access tab".
    const [base, access, activity] = await Promise.all([
      getProjectFn({ data }),
      deps.tab === "access"
        ? projectAccessFn({ data }).catch(() => null)
        : null,
      deps.tab === "activity" ? auditLogFn({ data }).catch(() => null) : null,
    ]);
    return {
      ...base,
      access: base.project.permission === "manager" ? access : null,
      activity,
    };
  },
  component: ProjectPage,
});
