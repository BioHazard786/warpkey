import { IconBuilding, IconFolder, IconNotes } from "@tabler/icons-react";
import { useForm } from "@tanstack/react-form";
import { useId } from "react";
import { z } from "zod";

import { TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { notifyError } from "@/lib/errors";

export interface ProjectValues {
  clientName: string;
  description: string;
  name: string;
}

const NO_CLIENTS: string[] = [];
const EMPTY: ProjectValues = { clientName: "", description: "", name: "" };

/** The name / client / description form, for new and existing projects. */
export const ProjectDialog = ({
  clients = NO_CLIENTS,
  description,
  initial = EMPTY,
  onOpenChange,
  onSave,
  open,
  submitLabel,
  title,
}: {
  /** Existing client names, offered as suggestions. */
  clients?: string[];
  description: string;
  initial?: ProjectValues;
  onOpenChange: (open: boolean) => void;
  onSave: (values: ProjectValues) => Promise<unknown>;
  open: boolean;
  submitLabel: string;
  title: string;
}) => {
  const listId = useId();
  const form = useForm({
    defaultValues: initial,
    onSubmit: async ({ value }) => {
      try {
        await onSave(value);
        onOpenChange(false);
        form.reset();
      } catch (error) {
        notifyError(error);
      }
    },
  });
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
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
              {(field) => (
                <TextField
                  field={field}
                  icon={<IconFolder />}
                  label="Project name"
                />
              )}
            </form.Field>
            <form.Field name="clientName">
              {(field) => (
                <TextField
                  field={field}
                  icon={<IconBuilding />}
                  label="Client"
                  list={listId}
                />
              )}
            </form.Field>
            <datalist id={listId}>
              {clients.map((client) => (
                <option key={client} value={client}>
                  {client}
                </option>
              ))}
            </datalist>
            <form.Field name="description">
              {(field) => (
                <TextField
                  field={field}
                  icon={<IconNotes />}
                  label="Description"
                />
              )}
            </form.Field>
            <form.Subscribe selector={(s) => s.isSubmitting}>
              {(submitting) => (
                <Button disabled={submitting} type="submit">
                  {submitting ? <Spinner data-icon="inline-start" /> : null}
                  {submitLabel}
                </Button>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
};
