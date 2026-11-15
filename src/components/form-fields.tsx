import type { AnyFieldApi } from "@tanstack/react-form";
import type { ComponentProps } from "react";

import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface TextFieldProps extends Omit<
  ComponentProps<typeof Input>,
  "id" | "name" | "onChange" | "value"
> {
  description?: string;
  field: AnyFieldApi;
  label: string;
}

/** A labelled input bound to a TanStack Form field, with validation state. */
export const TextField = ({
  description,
  field,
  label,
  ...props
}: TextFieldProps) => {
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
  return (
    <Field data-invalid={invalid || undefined}>
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      <Input
        aria-invalid={invalid || undefined}
        id={field.name}
        name={field.name}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.value)}
        value={field.state.value as string}
        {...props}
      />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
    </Field>
  );
};

interface TextAreaFieldProps extends Omit<
  ComponentProps<typeof Textarea>,
  "id" | "name" | "onChange" | "value"
> {
  description?: string;
  field: AnyFieldApi;
  label: string;
}

export const TextAreaField = ({
  description,
  field,
  label,
  ...props
}: TextAreaFieldProps) => (
  <Field>
    <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
    <Textarea
      id={field.name}
      name={field.name}
      onBlur={field.handleBlur}
      onChange={(e) => field.handleChange(e.target.value)}
      value={field.state.value as string}
      {...props}
    />
    {description ? <FieldDescription>{description}</FieldDescription> : null}
  </Field>
);
