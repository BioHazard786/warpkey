import { IconEye, IconEyeOff, IconLock, IconMail } from "@tabler/icons-react";
import type { AnyFieldApi } from "@tanstack/react-form";
import { useState } from "react";
import type { ComponentProps, ReactNode } from "react";

import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupTextarea,
} from "@/components/ui/input-group";

interface Bound {
  description?: string;
  field: AnyFieldApi;
  label: string;
}

const invalidOf = (field: AnyFieldApi) =>
  field.state.meta.isTouched && !field.state.meta.isValid;

/** Label, hint and error around a control, the same way for every field. */
const FieldShell = ({
  children,
  description,
  field,
  label,
}: Omit<Bound, "field"> & { children: ReactNode; field: AnyFieldApi }) => {
  const invalid = invalidOf(field);
  return (
    <Field data-invalid={invalid || undefined}>
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      {children}
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
    </Field>
  );
};

const bind = (field: AnyFieldApi) => ({
  "aria-invalid": invalidOf(field) || undefined,
  id: field.name,
  name: field.name,
  onBlur: field.handleBlur,
  value: field.state.value as string,
});

// Leading icons the warp family uses whenever a field doesn't pick its own.
const DEFAULT_ICONS: Partial<Record<string, ReactNode>> = {
  email: <IconMail />,
  password: <IconLock />,
};

interface TextFieldProps
  extends
    Bound,
    Omit<
      ComponentProps<typeof InputGroupInput>,
      "id" | "name" | "onChange" | "value"
    > {
  /** Leading icon; email and password fields get one by default. */
  icon?: ReactNode;
  /** Buttons at the end of the field, e.g. a generator. */
  trailing?: ReactNode;
}

/** A labelled input group bound to a TanStack Form field, with validation state. */
export const TextField = ({
  description,
  field,
  icon,
  label,
  trailing,
  type = "text",
  ...props
}: TextFieldProps) => {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const lead = icon ?? DEFAULT_ICONS[type];
  return (
    <FieldShell description={description} field={field} label={label}>
      <InputGroup>
        {lead ? <InputGroupAddon>{lead}</InputGroupAddon> : null}
        <InputGroupInput
          {...bind(field)}
          onChange={(e) => field.handleChange(e.target.value)}
          type={isPassword && shown ? "text" : type}
          {...props}
        />
        {isPassword || trailing ? (
          <InputGroupAddon align="inline-end">
            {trailing}
            {isPassword ? (
              <InputGroupButton
                aria-label={shown ? "Hide password" : "Show password"}
                aria-pressed={shown}
                onClick={() => setShown((s) => !s)}
                size="icon-xs"
              >
                {shown ? <IconEyeOff /> : <IconEye />}
              </InputGroupButton>
            ) : null}
          </InputGroupAddon>
        ) : null}
      </InputGroup>
    </FieldShell>
  );
};

interface TextAreaFieldProps
  extends
    Bound,
    Omit<
      ComponentProps<typeof InputGroupTextarea>,
      "id" | "name" | "onChange" | "value"
    > {}

export const TextAreaField = ({
  description,
  field,
  label,
  ...props
}: TextAreaFieldProps) => (
  <FieldShell description={description} field={field} label={label}>
    <InputGroup>
      <InputGroupTextarea
        {...bind(field)}
        onChange={(e) => field.handleChange(e.target.value)}
        {...props}
      />
    </InputGroup>
  </FieldShell>
);
