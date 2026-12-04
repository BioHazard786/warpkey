/** Projects bucketed by client, clients in name order and unassigned ones last. */
export const groupByClient = <T extends { clientName: string | null }>(
  projects: T[]
) => {
  const groups = new Map<string | null, T[]>();
  for (const project of projects) {
    const group = groups.get(project.clientName);
    if (group) {
      group.push(project);
    } else {
      groups.set(project.clientName, [project]);
    }
  }
  return [...groups]
    .map(([client, members]) => ({ client, projects: members }))
    .toSorted(
      (a, b) =>
        Number(a.client === null) - Number(b.client === null) ||
        (a.client ?? "").localeCompare(b.client ?? "")
    );
};
