import { IconTrash } from "@tabler/icons-react";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { notifyError, notifySuccess } from "@/lib/errors";
import {
  grantCredentialFn,
  removeProjectMemberFn,
  revokeCredentialGrantFn,
  setProjectMemberFn,
} from "@/server/functions/vault";
import type { projectAccessFn } from "@/server/functions/vault";

type AccessData = Awaited<ReturnType<typeof projectAccessFn>>;

interface Props {
  credentials: { id: string; title: string }[];
  data: AccessData;
  projectId: string;
}

const ROLE_ITEMS = [
  { label: "Viewer", value: "viewer" },
  { label: "Editor", value: "editor" },
  { label: "Manager", value: "manager" },
];
const GRANT_ITEMS = [
  { label: "Can view", value: "viewer" },
  { label: "Can edit", value: "editor" },
];

const SimpleSelect = ({
  items,
  onChange,
  placeholder,
  value,
}: {
  items: { label: string; value: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  value: string | null;
}) => (
  <Select items={items} onValueChange={(v) => v && onChange(v)} value={value}>
    <SelectTrigger className="w-full">
      <SelectValue placeholder={placeholder} />
    </SelectTrigger>
    <SelectContent alignItemWithTrigger={false}>
      <SelectGroup>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectGroup>
    </SelectContent>
  </Select>
);

export const AccessTab = ({ credentials, data, projectId }: Props) => {
  const router = useRouter();
  const setMember = useServerFn(setProjectMemberFn);
  const removeMember = useServerFn(removeProjectMemberFn);
  const grant = useServerFn(grantCredentialFn);
  const revoke = useServerFn(revokeCredentialGrantFn);

  const [memberUser, setMemberUser] = useState<string | null>(null);
  const [memberRole, setMemberRole] = useState("viewer");
  const [grantCred, setGrantCred] = useState<string | null>(null);
  const [grantUser, setGrantUser] = useState<string | null>(null);
  const [grantPerm, setGrantPerm] = useState("viewer");

  const run = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action();
      await router.invalidate();
      notifySuccess(done);
    } catch (error) {
      notifyError(error);
    }
  };

  // Owners/admins already see every project, so they're not assignable here.
  const assignable = data.users
    .filter((u) => u.role !== "owner" && u.role !== "admin")
    .map((u) => ({ label: `${u.name} (${u.email})`, value: u.id }));

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Project members</h2>
        <p className="text-muted-foreground text-xs">
          Members see every credential in this project at their role. Owners and
          admins always have full access.
        </p>
        {data.access.members.length > 0 ? (
          <ItemGroup>
            {data.access.members.map((m) => (
              <Item key={m.userId} variant="outline">
                <ItemContent>
                  <ItemTitle>{m.name}</ItemTitle>
                  <ItemDescription>{m.email}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  {m.userId === data.access.createdBy ? (
                    <Badge variant="secondary">creator</Badge>
                  ) : (
                    <>
                      <div className="w-32">
                        <SimpleSelect
                          items={ROLE_ITEMS}
                          onChange={(role) =>
                            run(
                              () =>
                                setMember({
                                  data: {
                                    projectId,
                                    role: role as
                                      | "viewer"
                                      | "editor"
                                      | "manager",
                                    userId: m.userId,
                                  },
                                }),
                              "Role updated"
                            )
                          }
                          value={m.role}
                        />
                      </div>
                      <Button
                        aria-label={`Remove ${m.name}`}
                        onClick={() =>
                          run(
                            () =>
                              removeMember({
                                data: { projectId, userId: m.userId },
                              }),
                            "Member removed"
                          )
                        }
                        size="icon-sm"
                        variant="ghost"
                      >
                        <IconTrash />
                      </Button>
                    </>
                  )}
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        ) : null}
        <FieldGroup className="sm:flex-row sm:items-end">
          <Field>
            <FieldLabel>Add a person</FieldLabel>
            <SimpleSelect
              items={assignable}
              onChange={setMemberUser}
              placeholder="Choose a person"
              value={memberUser}
            />
          </Field>
          <Field className="sm:w-36">
            <FieldLabel>Role</FieldLabel>
            <SimpleSelect
              items={ROLE_ITEMS}
              onChange={setMemberRole}
              value={memberRole}
            />
          </Field>
          <Button
            disabled={!memberUser}
            onClick={() =>
              memberUser &&
              run(
                () =>
                  setMember({
                    data: {
                      projectId,
                      role: memberRole as "viewer" | "editor" | "manager",
                      userId: memberUser,
                    },
                  }),
                "Member added"
              ).then(() => setMemberUser(null))
            }
          >
            Add
          </Button>
        </FieldGroup>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Shared credentials</h2>
        <p className="text-muted-foreground text-xs">
          Give someone access to a single credential without the whole project.
        </p>
        {data.access.grants.length > 0 ? (
          <ItemGroup>
            {data.access.grants.map((g) => (
              <Item key={`${g.credentialId}-${g.userId}`} variant="outline">
                <ItemContent>
                  <ItemTitle>{g.credentialTitle}</ItemTitle>
                  <ItemDescription>
                    {g.name} ({g.email})
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Badge variant="outline">
                    {g.permission === "editor" ? "can edit" : "can view"}
                  </Badge>
                  <Button
                    aria-label={`Revoke ${g.name}`}
                    onClick={() =>
                      run(
                        () =>
                          revoke({
                            data: {
                              credentialId: g.credentialId,
                              userId: g.userId,
                            },
                          }),
                        "Access revoked"
                      )
                    }
                    size="icon-sm"
                    variant="ghost"
                  >
                    <IconTrash />
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        ) : null}
        <FieldGroup className="sm:flex-row sm:items-end">
          <Field>
            <FieldLabel>Credential</FieldLabel>
            <SimpleSelect
              items={credentials.map((c) => ({ label: c.title, value: c.id }))}
              onChange={setGrantCred}
              placeholder="Choose a credential"
              value={grantCred}
            />
          </Field>
          <Field>
            <FieldLabel>Person</FieldLabel>
            <SimpleSelect
              items={assignable}
              onChange={setGrantUser}
              placeholder="Choose a person"
              value={grantUser}
            />
          </Field>
          <Field className="sm:w-32">
            <FieldLabel>Access</FieldLabel>
            <SimpleSelect
              items={GRANT_ITEMS}
              onChange={setGrantPerm}
              value={grantPerm}
            />
          </Field>
          <Button
            disabled={!(grantCred && grantUser)}
            onClick={() =>
              grantCred &&
              grantUser &&
              run(
                () =>
                  grant({
                    data: {
                      credentialId: grantCred,
                      permission: grantPerm as "viewer" | "editor",
                      userId: grantUser,
                    },
                  }),
                "Access granted"
              )
            }
          >
            Share
          </Button>
        </FieldGroup>
      </section>
    </div>
  );
};
