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

export function isActive(mode: string, selected: boolean) {
  return mode === "always" || (selected && (mode === "auto" || mode === "manual"));
}
