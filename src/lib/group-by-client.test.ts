import { describe, expect, it } from "vitest";

import { groupByClient } from "./group-by-client";

describe(groupByClient, () => {
  it("groups by client in name order, with unassigned projects last", () => {
    const projects = [
      { clientName: null, name: "a" },
      { clientName: "Zeta", name: "b" },
      { clientName: "Acme", name: "c" },
      { clientName: "Zeta", name: "d" },
    ];
    expect(
      groupByClient(projects).map((g) => [
        g.client,
        g.projects.map((p) => p.name),
      ])
    ).toStrictEqual([
      ["Acme", ["c"]],
      ["Zeta", ["b", "d"]],
      [null, ["a"]],
    ]);
  });
});
