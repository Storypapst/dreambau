// Shared between the browser and CLI. Never return a mixed or truncated handover.
export async function readHandover(load: (query: string) => Promise<unknown>, locale: "de" | "en" = "de") {
  let revision = "",
    markdown = "";
  for (let cursor = 0; cursor < 512; cursor++) {
    const page = (await load(
      `?locale=${locale}&cursor=${cursor}` + (cursor ? "&revision=" + revision : ""),
    )) as { markdown: string; nextCursor: number | null; revision: string };
    if (
      typeof page.markdown !== "string" ||
      !/^[a-f0-9]{64}$/.test(page.revision) ||
      (cursor && page.revision !== revision)
    )
      throw Error("invalid_handover");
    markdown += page.markdown;
    revision = page.revision;
    if (page.nextCursor === null) return markdown;
    if (page.nextCursor !== cursor + 1) throw Error("invalid_cursor");
  }
  throw Error("handover_too_large");
}
