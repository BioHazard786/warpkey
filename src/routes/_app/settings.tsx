import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { Switch } from "@/components/ui/switch";
import { authClient } from "@/lib/auth-client";
import { formatDateTime } from "@/lib/credential-labels";
import { notifyError, notifySuccess } from "@/lib/errors";
import { getSettingsFn, updateSettingsFn } from "@/server/functions/settings";

interface SessionRow {
  id: string;
  token: string;
  createdAt: Date;
  userAgent?: string | null;
}

const SessionsCard = () => {
  const { data: current } = authClient.useSession();
  const [sessions, setSessions] = useState<SessionRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data } = await authClient.listSessions();
      if (!cancelled && data) {
        setSessions(data);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const revoke = async (token: string) => {
    const { error } = await authClient.revokeSession({ token });
    if (error) {
      notifyError(new Error(error.message));
      return;
    }
    notifySuccess("Session revoked");
    setSessions((rows) => rows.filter((row) => row.token !== token));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Active sessions</CardTitle>
        <CardDescription>
          Devices currently signed in to your account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ItemGroup>
          {sessions.map((s) => (
            <Item key={s.id} variant="outline">
              <ItemContent>
                <ItemTitle>{s.userAgent ?? "Unknown device"}</ItemTitle>
                <ItemDescription>
                  Signed in {formatDateTime(s.createdAt)}
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                {s.token === current?.session.token ? (
                  <Badge variant="secondary">this device</Badge>
                ) : (
                  <Button
                    onClick={() => revoke(s.token)}
                    size="sm"
                    variant="ghost"
                  >
                    Revoke
                  </Button>
                )}
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      </CardContent>
    </Card>
  );
};

const SettingsPage = () => {
  const settings = Route.useLoaderData();
  const { user } = Route.useRouteContext();
  const router = useRouter();
  const update = useServerFn(updateSettingsFn);

  const toggle = async (membersCanCreateProjects: boolean) => {
    try {
      await update({ data: { membersCanCreateProjects } });
      await router.invalidate();
      notifySuccess("Settings saved");
    } catch (error) {
      notifyError(error);
    }
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <h1 className="text-lg font-semibold">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle>Your account</CardTitle>
          <CardDescription>
            {user.name} · {user.email}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Badge variant="secondary">{user.role}</Badge>
        </CardContent>
      </Card>

      {user.role === "owner" ? (
        <Card>
          <CardHeader>
            <CardTitle>Workspace</CardTitle>
          </CardHeader>
          <CardContent>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="members-create">
                  Members can create projects
                </FieldLabel>
                <FieldDescription>
                  When off, only owners and admins can create projects. Creators
                  always manage their own projects.
                </FieldDescription>
              </FieldContent>
              <Switch
                checked={settings.membersCanCreateProjects}
                id="members-create"
                onCheckedChange={toggle}
              />
            </Field>
          </CardContent>
        </Card>
      ) : null}

      <SessionsCard />
    </div>
  );
};

export const Route = createFileRoute("/_app/settings")({
  component: SettingsPage,
  loader: () => getSettingsFn(),
});
