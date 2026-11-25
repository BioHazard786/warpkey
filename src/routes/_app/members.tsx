import { IconDots, IconUserPlus } from "@tabler/icons-react";
import { useForm } from "@tanstack/react-form";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";

import { CopyBlock } from "@/components/copy-block";
import { TextField } from "@/components/form-fields";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldGroup } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { notifyError, notifySuccess } from "@/lib/errors";
import { asRole, hasRole, outranks } from "@/lib/roles";
import { methodLabel } from "@/lib/sign-in-methods";
import {
  changeRoleFn,
  createInviteFn,
  createResetLinkFn,
  listMembersFn,
  offboardFn,
  revokeLinkFn,
} from "@/server/functions/members";

interface Member {
  banned: boolean | null;
  email: string;
  id: string;
  methods: string[];
  name: string;
  role: string | null;
}

const canResetPassword = (member: Member) =>
  member.methods.length === 0 || member.methods.includes("password");

const formatExpiry = (date: Date) =>
  new Date(date).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

const MembersPage = () => {
  const { links, members } = Route.useLoaderData();
  const { user } = Route.useRouteContext();
  const router = useRouter();
  const createInvite = useServerFn(createInviteFn);
  const createReset = useServerFn(createResetLinkFn);
  const revokeLink = useServerFn(revokeLinkFn);
  const changeRole = useServerFn(changeRoleFn);
  const offboard = useServerFn(offboardFn);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [shown, setShown] = useState<{
    description: string;
    title: string;
    url: string;
  } | null>(null);
  const [offboarding, setOffboarding] = useState<Member | null>(null);

  const run = async (action: () => Promise<unknown>, success?: string) => {
    try {
      await action();
      await router.invalidate();
      if (success) {
        notifySuccess(success);
      }
    } catch (error) {
      notifyError(error);
    }
  };

  const form = useForm({
    defaultValues: { email: "", role: "member" as "admin" | "member" },
    onSubmit: async ({ value }) => {
      try {
        const result = await createInvite({ data: value });
        await router.invalidate();
        setInviteOpen(false);
        form.reset();
        setShown({
          description: `Send this one-time link to ${value.email}. It expires ${formatExpiry(result.expiresAt)}.`,
          title: "Invite link",
          url: result.url,
        });
      } catch (error) {
        notifyError(error);
      }
    },
  });

  const resetPassword = async (member: Member) => {
    try {
      const result = await createReset({ data: { userId: member.id } });
      setShown({
        description: `Send this to ${member.name}. It expires ${formatExpiry(result.expiresAt)} and signs out their other sessions when used.`,
        title: "Password reset link",
        url: result.url,
      });
    } catch (error) {
      notifyError(error);
    }
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Members</h1>
        <Button onClick={() => setInviteOpen(true)}>
          <IconUserPlus data-icon="inline-start" />
          Invite member
        </Button>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Member</TableHead>
            <TableHead>Role</TableHead>
            <TableHead className="w-12" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => {
            const role = asRole(member.role);
            const manageable = outranks(user.role, role);
            return (
              <TableRow key={member.id}>
                <TableCell>
                  <div className="font-medium">{member.name}</div>
                  <div className="text-muted-foreground">{member.email}</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {member.methods.map((method) => (
                      <Badge key={method} variant="outline">
                        {methodLabel(method)}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={role === "member" ? "outline" : "secondary"}
                    >
                      {role}
                    </Badge>
                    {member.banned ? (
                      <Badge variant="destructive">offboarded</Badge>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell>
                  {manageable && !member.banned ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            aria-label={`Actions for ${member.name}`}
                            size="icon-sm"
                            variant="ghost"
                          />
                        }
                      >
                        <IconDots />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuGroup>
                          {user.role === "owner" ? (
                            <DropdownMenuItem
                              onClick={() =>
                                run(
                                  () =>
                                    changeRole({
                                      data: {
                                        role:
                                          role === "admin" ? "member" : "admin",
                                        userId: member.id,
                                      },
                                    }),
                                  "Role updated"
                                )
                              }
                            >
                              {role === "admin" ? "Make member" : "Make admin"}
                            </DropdownMenuItem>
                          ) : null}
                          {/* OAuth-only members have no password to reset. */}
                          {canResetPassword(member) ? (
                            <DropdownMenuItem
                              onClick={() => resetPassword(member)}
                            >
                              Create password reset link
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuItem
                            onClick={() => setOffboarding(member)}
                            variant="destructive"
                          >
                            Offboard
                          </DropdownMenuItem>
                        </DropdownMenuGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {links.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium">Pending links</h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {links.map((link) => (
                <TableRow key={link.id}>
                  <TableCell>{link.email}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{link.type}</Badge>
                  </TableCell>
                  <TableCell>{formatExpiry(link.expiresAt)}</TableCell>
                  <TableCell>
                    {/* Only the owner issues admin invites, so only the owner revokes them. */}
                    {link.role === "admin" && user.role !== "owner" ? null : (
                      <Button
                        onClick={() =>
                          run(
                            () => revokeLink({ data: { linkId: link.id } }),
                            "Link revoked"
                          )
                        }
                        size="sm"
                        variant="ghost"
                      >
                        Revoke
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ) : null}

      <Dialog onOpenChange={setInviteOpen} open={inviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite a member</DialogTitle>
            <DialogDescription>
              You&apos;ll get a one-time link to send them. No email is sent.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              form.handleSubmit();
            }}
          >
            <FieldGroup>
              <form.Field name="email" validators={{ onBlur: z.email() }}>
                {(field) => (
                  <TextField field={field} label="Email" type="email" />
                )}
              </form.Field>
              {user.role === "owner" ? (
                <form.Field name="role">
                  {(field) => (
                    <ToggleGroup
                      onValueChange={(value) => {
                        const [next] = value;
                        if (next === "admin" || next === "member") {
                          field.handleChange(next);
                        }
                      }}
                      value={[field.state.value]}
                      variant="outline"
                    >
                      <ToggleGroupItem value="member">Member</ToggleGroupItem>
                      <ToggleGroupItem value="admin">Admin</ToggleGroupItem>
                    </ToggleGroup>
                  )}
                </form.Field>
              ) : null}
              <form.Subscribe selector={(s) => s.isSubmitting}>
                {(submitting) => (
                  <Button disabled={submitting} type="submit">
                    {submitting ? <Spinner data-icon="inline-start" /> : null}
                    Create invite link
                  </Button>
                )}
              </form.Subscribe>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        onOpenChange={(open) => !open && setShown(null)}
        open={Boolean(shown)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{shown?.title}</DialogTitle>
            <DialogDescription>{shown?.description}</DialogDescription>
          </DialogHeader>
          {shown ? <CopyBlock label="Link" value={shown.url} /> : null}
        </DialogContent>
      </Dialog>

      <AlertDialog
        onOpenChange={(open) => !open && setOffboarding(null)}
        open={Boolean(offboarding)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Offboard {offboarding?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              They&apos;ll be signed out everywhere and can&apos;t sign in
              again. Remember to rotate any credentials they had access to.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = offboarding;
                setOffboarding(null);
                if (target) {
                  run(
                    () => offboard({ data: { userId: target.id } }),
                    "Member offboarded"
                  );
                }
              }}
              variant="destructive"
            >
              Offboard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export const Route = createFileRoute("/_app/members")({
  beforeLoad: ({ context }) => {
    if (!hasRole(context.user.role, "admin")) {
      throw redirect({ to: "/" });
    }
  },
  component: MembersPage,
  loader: () => listMembersFn(),
});
