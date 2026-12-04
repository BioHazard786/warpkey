import { IconFolders, IconMoodSmile, IconPlus } from "@tabler/icons-react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { PageHeader, Section } from "@/components/page-header";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { groupByClient } from "@/lib/group-by-client";
import { createProjectFn, listProjectsFn } from "@/server/functions/vault";

type ProjectItem = Awaited<
  ReturnType<typeof listProjectsFn>
>["projects"][number];

const ProjectGrid = ({ projects }: { projects: ProjectItem[] }) => (
  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {projects.map((p) => (
      <Item
        key={p.id}
        render={<Link params={{ projectId: p.id }} to="/projects/$projectId" />}
        variant="outline"
      >
        <ItemMedia variant="icon">
          <IconFolders />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>{p.name}</ItemTitle>
          <ItemDescription>{p.description ?? "No description"}</ItemDescription>
        </ItemContent>
        {p.access === "credential" ? (
          <Badge variant="outline">shared items only</Badge>
        ) : null}
        {p.archivedAt ? <Badge variant="secondary">archived</Badge> : null}
      </Item>
    ))}
  </div>
);

/** One section per client; a plain grid until any project has a client. */
const ClientGroups = ({ projects }: { projects: ProjectItem[] }) => {
  const groups = groupByClient(projects);
  if (groups.every((g) => g.client === null)) {
    return <ProjectGrid projects={projects} />;
  }
  return (
    <div className="flex flex-col gap-10">
      {groups.map((g) => (
        <Section
          aside={g.projects.length}
          key={g.client ?? ""}
          title={g.client ?? "No client"}
        >
          <ProjectGrid projects={g.projects} />
        </Section>
      ))}
    </div>
  );
};

const ProjectsPage = () => {
  const { canCreate, projects } = Route.useLoaderData();
  const [creating, setCreating] = useState(false);
  const router = useRouter();
  const create = useServerFn(createProjectFn);

  return (
    <div className="flex flex-col">
      <PageHeader
        actions={
          canCreate && projects.length > 0 ? (
            <Button onClick={() => setCreating(true)}>
              <IconPlus data-icon="inline-start" />
              New project
            </Button>
          ) : null
        }
        description="One project per client, each with its own credentials and access."
        title="Projects"
      />

      {projects.length === 0 ? (
        <Empty variant="outline">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <IconMoodSmile />
            </EmptyMedia>
            <EmptyTitle>No projects yet</EmptyTitle>
            <EmptyDescription>
              {canCreate
                ? "Create a project for each client to start storing credentials."
                : "Ask an admin to share a project with you."}
            </EmptyDescription>
          </EmptyHeader>
          {canCreate ? (
            <EmptyContent>
              <Button onClick={() => setCreating(true)}>
                <IconPlus data-icon="inline-start" />
                New project
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <ClientGroups projects={projects} />
      )}

      <ProjectDialog
        clients={groupByClient(projects).flatMap((g) => g.client ?? [])}
        description="One project per client or engagement. You can share it with people afterwards."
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
  component: ProjectsPage,
  loader: () => listProjectsFn(),
});
