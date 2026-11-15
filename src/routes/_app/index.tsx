import { IconFolders, IconMoodSmile, IconPlus } from "@tabler/icons-react";
import { useForm } from "@tanstack/react-form";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";

import { TextField } from "@/components/form-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { FieldGroup } from "@/components/ui/field";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { notifyError } from "@/lib/errors";
import { createProjectFn, listProjectsFn } from "@/server/functions/vault";

const NewProjectDialog = ({
  onOpenChange,
  open,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const router = useRouter();
  const create = useServerFn(createProjectFn);
  const form = useForm({
    defaultValues: { clientName: "", description: "", name: "" },
    onSubmit: async ({ value }) => {
      try {
        const project = await create({ data: value });
        onOpenChange(false);
        form.reset();
        await router.navigate({
          params: { projectId: project.id },
          to: "/projects/$projectId",
        });
      } catch (error) {
        notifyError(error);
      }
    },
  });
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>
            One project per client or engagement. You can share it with people
            afterwards.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
        >
          <FieldGroup>
            <form.Field
              name="name"
              validators={{ onBlur: z.string().trim().min(1) }}
            >
              {(field) => <TextField field={field} label="Project name" />}
            </form.Field>
            <form.Field name="clientName">
              {(field) => <TextField field={field} label="Client" />}
            </form.Field>
            <form.Field name="description">
              {(field) => <TextField field={field} label="Description" />}
            </form.Field>
            <form.Subscribe selector={(s) => s.isSubmitting}>
              {(submitting) => (
                <Button disabled={submitting} type="submit">
                  {submitting ? <Spinner data-icon="inline-start" /> : null}
                  Create project
                </Button>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const ProjectsPage = () => {
  const { canCreate, projects } = Route.useLoaderData();
  const [creating, setCreating] = useState(false);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Projects</h1>
        {canCreate && projects.length > 0 ? (
          <Button onClick={() => setCreating(true)}>
            <IconPlus data-icon="inline-start" />
            New project
          </Button>
        ) : null}
      </div>

      {projects.length === 0 ? (
        <Empty>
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <Item
              key={p.id}
              render={
                <Link params={{ projectId: p.id }} to="/projects/$projectId" />
              }
              variant="outline"
            >
              <ItemMedia variant="icon">
                <IconFolders />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{p.name}</ItemTitle>
                <ItemDescription>
                  {p.clientName ?? p.description ?? "No client set"}
                </ItemDescription>
              </ItemContent>
              {p.access === "credential" ? (
                <Badge variant="outline">shared items only</Badge>
              ) : null}
              {p.archivedAt ? (
                <Badge variant="secondary">archived</Badge>
              ) : null}
            </Item>
          ))}
        </div>
      )}

      <NewProjectDialog onOpenChange={setCreating} open={creating} />
    </div>
  );
};

export const Route = createFileRoute("/_app/")({
  component: ProjectsPage,
  loader: () => listProjectsFn(),
});
