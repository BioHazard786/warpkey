import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { KeyRing } from "@/server/crypto";
import { createTestDb } from "@/test/db";
import type { TestDb } from "@/test/db";
import { addProjectMember, makeProject, makeUser } from "@/test/factories";
import { makeKeyRing } from "@/test/keyring";

import { grantCredential } from "./access-admin";
import { createCredential } from "./credentials";
import { getSearchIndex } from "./search";

describe(getSearchIndex, () => {
  let t: TestDb;
  let ring: KeyRing;
  beforeAll(async () => {
    t = await createTestDb();
    ring = await makeKeyRing();
  });
  beforeEach(() => t.reset());

  afterAll(() => t.dispose());

  const seed = async () => {
    const owner = await makeUser(t.db, { role: "owner" });
    const ownerActor = { id: owner.id, role: "owner" as const };
    const acme = await makeProject(t.db, owner.id, { name: "Acme" });
    const old = await makeProject(t.db, owner.id, {
      archivedAt: new Date(),
      name: "Old",
    });
    const mk = (projectId: string, title: string) =>
      createCredential(t.db, ring, ownerActor, projectId, {
        secret: { password: "super-secret-pw" },
        title,
        type: "login",
        username: "me",
      });
    const hosting = await mk(acme.id, "Hosting");
    const dns = await mk(acme.id, "DNS");
    await mk(old.id, "Legacy");
    return { acme, dns, hosting, old, owner, ownerActor };
  };

  it("gives admins every project and credential, archived ones flagged", async () => {
    const { ownerActor } = await seed();
    const index = await getSearchIndex(t.db, ownerActor);
    expect(index.credentials.map((c) => c.title).toSorted()).toStrictEqual([
      "DNS",
      "Hosting",
      "Legacy",
    ]);
    const legacy = index.credentials.find((c) => c.title === "Legacy");
    expect(legacy).toMatchObject({ archived: true, projectName: "Old" });
  });

  it("gives a project member that project's credentials only", async () => {
    const { acme, owner } = await seed();
    const member = await makeUser(t.db);
    await addProjectMember(t.db, acme.id, member.id, "viewer", owner.id);
    const index = await getSearchIndex(t.db, { id: member.id, role: "member" });
    expect(index.projects.map((p) => p.name)).toStrictEqual(["Acme"]);
    expect(index.credentials.map((c) => c.title).toSorted()).toStrictEqual([
      "DNS",
      "Hosting",
    ]);
  });

  it("hides archived projects and their credentials from non-managers", async () => {
    const { acme, old, owner } = await seed();
    const member = await makeUser(t.db);
    await addProjectMember(t.db, acme.id, member.id, "editor", owner.id);
    await addProjectMember(t.db, old.id, member.id, "editor", owner.id);
    const index = await getSearchIndex(t.db, { id: member.id, role: "member" });
    expect(index.projects.map((p) => p.name)).toStrictEqual(["Acme"]);
    expect(index.credentials.map((c) => c.projectName)).not.toContain("Old");
  });

  it("keeps archived projects searchable for their managers", async () => {
    const { old, owner } = await seed();
    const manager = await makeUser(t.db);
    await addProjectMember(t.db, old.id, manager.id, "manager", owner.id);
    const index = await getSearchIndex(t.db, {
      id: manager.id,
      role: "member",
    });
    expect(index.projects.map((p) => p.name)).toStrictEqual(["Old"]);
    expect(index.credentials.map((c) => c.title)).toStrictEqual(["Legacy"]);
  });

  it("merges membership and direct grants without duplicates", async () => {
    const { acme, dns, owner, ownerActor } = await seed();
    const other = await makeProject(t.db, owner.id, { name: "Other" });
    const vpn = await createCredential(t.db, ring, ownerActor, other.id, {
      secret: { password: "super-secret-pw" },
      title: "VPN",
      type: "login",
    });
    const member = await makeUser(t.db);
    await addProjectMember(t.db, acme.id, member.id, "viewer", owner.id);
    // A grant inside a project they already see must not list DNS twice.
    await grantCredential(t.db, ownerActor, dns.id, member.id, "editor");
    await grantCredential(t.db, ownerActor, vpn.id, member.id, "viewer");
    const index = await getSearchIndex(t.db, { id: member.id, role: "member" });
    expect(index.credentials.map((c) => c.title).toSorted()).toStrictEqual([
      "DNS",
      "Hosting",
      "VPN",
    ]);
    expect(index.credentials.find((c) => c.title === "VPN")).toMatchObject({
      projectName: "Other",
    });
  });

  it("limits a credential-grant-only user to the granted credential", async () => {
    const { dns, ownerActor } = await seed();
    const contractor = await makeUser(t.db);
    await grantCredential(t.db, ownerActor, dns.id, contractor.id, "viewer");
    const index = await getSearchIndex(t.db, {
      id: contractor.id,
      role: "member",
    });
    expect(index.credentials.map((c) => c.title)).toStrictEqual(["DNS"]);
  });

  it("returns nothing for someone with no access", async () => {
    await seed();
    const stranger = await makeUser(t.db);
    await expect(
      getSearchIndex(t.db, { id: stranger.id, role: "member" })
    ).resolves.toStrictEqual({ credentials: [], projects: [] });
  });

  it("never includes secret material", async () => {
    const { ownerActor } = await seed();
    const json = JSON.stringify(await getSearchIndex(t.db, ownerActor));
    expect(json).not.toContain("super-secret-pw");
    expect(json).not.toMatch(/ciphertext|wrappedDek|dekIv/u);
  });
});
