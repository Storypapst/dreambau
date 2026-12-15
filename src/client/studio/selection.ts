type Entry = { group: string; name: string; mode: string };

// Measurements describe a past session. They never decide what the user allows.
export function onDemandGroups(rows: Entry[], active: Entry[]) {
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    if (row.mode !== "auto" || active.includes(row)) continue;
    const names = groups.get(row.group) ?? [];
    names.push(row.name);
    groups.set(row.group, names);
  }
  return Array.from(groups, ([group, names]) => group + " / " + names.join(", "));
}
