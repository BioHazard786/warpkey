import { IconMoodSmile, IconPlus } from "@tabler/icons-react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { EmptyState } from "@/components/empty-state";
import {
  Dot,
  PageHeader,
  Section,
  Stat,
  StatRow,
} from "@/components/page-header";
import { ProjectAvatar } from "@/components/project-avatar";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { UserAvatar } from "@/components/user-avatar";
import { groupByClient } from "@/lib/group-by-client";
import { createProjectFn, listProjectsFn } from "@/server/functions/vault";

type ProjectItem = Awaited<
  ReturnType<typeof listProjectsFn>
>["projects"][number];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What the row says about where this person's access comes from. */
const accessLabel = (p: ProjectItem) =>
  p.access === "credential" ? "shared items only" : (p.permission ?? "");

const SHOWN_MEMBERS = 3;

/** Who was added to the project; the list is empty for anyone who can't manage it. */
const Members = ({ members }: { members: ProjectItem["members"] }) =>
  members.length > 0 ? (
    <AvatarGroup
      // Phones need the width for the project's name.
      className="hidden sm:flex"
      title={members.map((m) => m.name).join(", ")}
    >
      <span className="sr-only">{plural(members.length, "member")}</span>
      {members.slice(0, SHOWN_MEMBERS).map((m) => (
        <UserAvatar className="size-6" key={m.id} user={m} />
      ))}
      {members.length > SHOWN_MEMBERS ? (
        <AvatarGroupCount aria-hidden className="size-6 text-xs">
          +{members.length - SHOWN_MEMBERS}
        </AvatarGroupCount>
      ) : null}
    </AvatarGroup>
  ) : null;

const ProjectRow = ({ project: p }: { project: ProjectItem }) => (
  <Item
    render={<Link params={{ projectId: p.id }} to="/projects/$projectId" />}
    variant="outline"
  >
    <ItemMedia variant="image">
      <ProjectAvatar className="size-full" name={p.id} />
    </ItemMedia>
    <ItemContent className="min-w-0">
      <ItemTitle className="max-w-full">
        <span className="truncate">{p.name}</span>
        {p.archivedAt ? <Badge variant="secondary">archived</Badge> : null}
      </ItemTitle>
      <ItemDescription className="line-clamp-1">
        {p.description ?? (
          <span className="font-mono text-xs">{accessLabel(p)}</span>
        )}
      </ItemDescription>
    </ItemContent>
    <Members members={p.members} />
    <ItemActions className="text-muted-foreground flex-col items-end gap-1 font-mono text-xs tabular-nums">
      {p.credentials === null ? null : (
        <span>{plural(p.credentials, "credential")}</span>
      )}
      {p.rotationDue ? (
        <span className="text-down-ink flex items-center gap-1.5">
          <Dot className="bg-down size-2" />
          {p.rotationDue} to rotate
        </span>
      ) : null}
    </ItemActions>
  </Item>
);

const ProjectList = ({ projects }: { projects: ProjectItem[] }) => (
  <ItemGroup className="grid gap-2 lg:grid-cols-2">
    {projects.map((p) => (
      <ProjectRow key={p.id} project={p} />
    ))}
  </ItemGroup>
);

/** One section per client; a single list until any project has a client. */
const ClientGroups = ({ projects }: { projects: ProjectItem[] }) => {
  const groups = groupByClient(projects);
  if (groups.every((g) => g.client === null)) {
    return (
      <Section aside={projects.length} title="Projects">
        <ProjectList projects={projects} />
      </Section>
    );
  }
  return (
    <>
      {groups.map((g) => (
        <Section
          aside={g.projects.length}
          key={g.client ?? ""}
          title={g.client ?? "No client"}
        >
          <ProjectList projects={g.projects} />
        </Section>
      ))}
    </>
  );
};

/** The vault at a glance: the family's pixel readouts. */
const Overview = ({ projects }: { projects: ProjectItem[] }) => {
  let credentials = 0;
  let rotationDue = 0;
  for (const p of projects) {
    credentials += p.credentials ?? 0;
    rotationDue += p.rotationDue ?? 0;
  }
  const clients = groupByClient(projects).filter((g) => g.client).length;
  return (
    <Section
      aside={rotationDue ? `${rotationDue} to rotate` : "nothing due"}
      title="Vault"
    >
      <StatRow>
        <Stat label="Projects">{projects.length}</Stat>
        <Stat label="Credentials">{credentials}</Stat>
        <Stat
          hint={rotationDue ? "flagged or past their date" : "all current"}
          label="Rotation due"
        >
          <span className="flex items-center gap-3">
            <Dot
              alert={rotationDue > 0}
              className={rotationDue ? "bg-down" : "bg-up"}
            />
            {rotationDue}
          </span>
        </Stat>
        <Stat label="Clients">{clients}</Stat>
      </StatRow>
    </Section>
  );
};

const ProjectsPage = () => {
  const { canCreate, projects } = Route.useLoaderData();
  const [creating, setCreating] = useState(false);
  const router = useRouter();
  const create = useServerFn(createProjectFn);
  const newProject = canCreate ? (
    <Button onClick={() => setCreating(true)}>
      <IconPlus data-icon="inline-start" />
      New project
    </Button>
  ) : null;

  return (
    <div className="flex flex-col">
      <PageHeader
        actions={projects.length > 0 ? newProject : null}
        description="One project per client, each with its own credentials and access."
        title="Projects"
      />

      {projects.length === 0 ? (
        <EmptyState
          description={
            canCreate
              ? "Create a project for each client to start storing credentials."
              : "Ask an admin to share a project with you."
          }
          icon={<IconMoodSmile />}
          title="No projects yet"
        >
          {newProject}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-10">
          <Overview projects={projects} />
          <ClientGroups projects={projects} />
        </div>
      )}

      <ProjectDialog
        clients={groupByClient(projects).flatMap((g) => g.client ?? [])}
        description="One per client or engagement."
        onOpenChange={setCreating}
        onSave={async (values) => {
          const project = await create({ data: values });
          await router.navigate({
            params: { projectId: project.id },
            to: "/projects/$projectId",
          });
        }}
        open={creating}
        submitLabel="Create project"
        title="New project"
      />
    </div>
  );
};

export const Route = createFileRoute("/_app/")({
  loader: () => listProjectsFn(),
  component: ProjectsPage,
  head: () => ({ meta: [{ title: "Projects · Warpkey" }] }),
});
