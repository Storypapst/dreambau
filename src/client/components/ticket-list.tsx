import { useEffect, useRef, useState } from "react";
import {
  ChevronRightIcon,
  FolderIcon,
  FileTextIcon,
  PlusIcon,
  XIcon,
  PaperclipIcon,
  CheckSquareIcon,
  ExternalLinkIcon,
} from "lucide-react";
import { api } from "@/api";
import type { Locale } from "@/i18n";
import type { WorkStateStore } from "../../server/work-state/store";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Badge } from "./ui/badge";
import { WorkStateResume } from "./work-state-resume";

type Item = ReturnType<WorkStateStore["getWorkItem"]>;
type Props = {
  items: Item[];
  visible: Item[];
  skills: string[];
  locale: Locale;
  busy: boolean;
  onSaved: (item: Item) => void;
  denyAccess: () => void;
  changeStatus: (item: Item, state: string) => void;
};
const select = "h-8 min-w-0 max-w-full rounded-md border bg-background px-2 text-sm";
const states = ["open", "in_progress", "blocked", "done"];
const links = (item: Item) => [
  ...new Set([...item.brief.evidence, ...(item.checkpoint?.evidenceLinks ?? [])]),
];
const sessions = (item: Item) => [
  ...item.brief.sessions,
  ...(item.checkpoint?.optionalSessionUrl
    ? [{ name: "Checkpoint", url: item.checkpoint.optionalSessionUrl }]
    : []),
];
function Reference({ url, name }: { url: string; name: string }) {
  return url.startsWith("https://") ? (
    <a
      className="inline-flex max-w-full items-center gap-1 break-all underline underline-offset-2"
      href={url}
      target="_blank"
      rel="noreferrer"
      title={url}
    >
      {name}
      <ExternalLinkIcon className="size-3 shrink-0" />
    </a>
  ) : (
    <span className="break-all">
      {name} · <code>{url}</code>
    </span>
  );
}
function ticketUrl(id: string) {
  return "/testmails/?ticket=" + encodeURIComponent(id) + "#coordination";
}
function focusId() {
  return typeof window === "undefined" ? null : new URLSearchParams(location.search).get("ticket");
}

function SkillOptions({ skills, selected }: { skills: string[]; selected: string }) {
  const groups = new Map<string, string[]>();
  for (const key of new Set([...skills, ...(selected ? [selected] : [])])) {
    const group = key.includes("/") ? key.split("/")[0] : "Skill";
    const list = groups.get(group) ?? [];
    list.push(key);
    groups.set(group, list);
  }
  return (
    <>
      {Array.from(groups, ([group, entries]) => (
        <optgroup label={group} key={group}>
          {entries.map((key) => (
            <option key={key} value={key}>
              {key.slice(key.indexOf("/") + 1)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

export function TicketList(props: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const byId = new Map(props.items.map((item) => [item.id, item]));
  const children = new Map<string | null, Item[]>();
  const matches = new Set<string>();
  for (const item of props.items) {
    const group = children.get(item.parentId) ?? [];
    group.push(item);
    children.set(item.parentId, group);
  }
  for (const hit of props.visible) {
    let current: Item | undefined = hit;
    while (current && !matches.has(current.id)) {
      matches.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
  }
  const filtering = props.visible.length !== props.items.length;
  const rows: { item: Item; level: number; hidden: boolean }[] = [];
  const stack = (children.get(null) ?? []).map((item) => ({ item, level: 0, hidden: false })).reverse();
  while (stack.length) {
    const row = stack.pop()!;
    rows.push(row);
    const list = children.get(row.item.id) ?? [];
    for (let i = list.length - 1; i >= 0; i--)
      stack.push({
        item: list[i],
        level: row.level + 1,
        hidden: row.hidden || (!filtering && collapsed.has(row.item.id)),
      });
  }
  return (
    <div className="min-w-0 divide-y">
      {rows.map(({ item, level, hidden }) => (
        <div
          key={item.id}
          hidden={hidden || !matches.has(item.id)}
          style={{ paddingInlineStart: Math.min(level, 3) * 14 }}
        >
          <TicketRow
            {...props}
            item={item}
            count={children.get(item.id)?.length ?? 0}
            collapsed={!filtering && collapsed.has(item.id)}
            filtering={filtering}
            toggle={() =>
              setCollapsed((prev) => {
                const next = new Set(prev);
                if (next.has(item.id)) next.delete(item.id);
                else next.add(item.id);
                return next;
              })
            }
          />
        </div>
      ))}
    </div>
  );
}
function TicketRow({
  item,
  items,
  skills,
  locale,
  busy,
  changeStatus,
  denyAccess,
  onSaved,
  count,
  collapsed,
  toggle,
  filtering,
}: Props & { item: Item; count: number; collapsed: boolean; toggle: () => void; filtering: boolean }) {
  const t = (de: string, en: string) => (locale === "de" ? de : en);
  const [open, setOpen] = useState(() => focusId() === item.id);
  const article = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState<Item | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    if (focusId() === item.id) article.current?.scrollIntoView?.({ block: "start" });
    return () => request.current?.abort();
  }, [item.id]);
  const edit = draft ?? item;
  const b = edit.brief;
  const patch = (changes: Partial<Item["brief"]>) => setDraft({ ...edit, brief: { ...b, ...changes } });
  const tests = item.brief.tests;
  const evidence = links(item);
  const chat = sessions(item);
  const parentCandidates = () => {
    const parents = new Map(items.map((row) => [row.id, row.parentId]));
    return items.filter((row) => {
      let id: string | null = row.id;
      while (id) {
        if (id === item.id) return false;
        id = parents.get(id) ?? null;
      }
      return true;
    });
  };
  async function save(next: Item) {
    if (saving || busy) return;
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setError("");
    try {
      const updated = await api<Item>("/work-state/items/" + item.id + "/ticket", {
        method: "PUT",
        signal: controller.signal,
        body: JSON.stringify({
          expectedVersion: next.version,
          epic: next.epic,
          brief: next.brief,
          ...(next.parentId !== item.parentId ? { parentId: next.parentId } : {}),
        }),
      });
      if (!controller.signal.aborted) {
        onSaved(updated);
        setDraft(null);
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      const code = e instanceof Error ? e.message : "";
      if (
        [
          "scope_denied",
          "strong_auth_required",
          "session_required",
          "unauthorized",
          "HTTP 403",
          "HTTP 401",
        ].includes(code)
      )
        return denyAccess();
      setOpen(true);
      setDraft(next);
      setError(
        code === "version_conflict"
          ? t(
              "Ticket geändert. Entwurf sichern und Seite neu laden.",
              "Ticket changed. Keep a copy and reload.",
            )
          : t("Speichern fehlgeschlagen. Prüfe Felder und Links.", "Save failed. Check fields and links."),
      );
    } finally {
      if (!controller.signal.aborted) setSaving(false);
    }
  }
  const remove = (label: string, action: () => void) => (
    <Button type="button" size="icon" variant="ghost" aria-label={label} onClick={action}>
      <XIcon />
    </Button>
  );
  const add = (label: string, action: () => void) => (
    <Button type="button" size="sm" variant="ghost" onClick={action}>
      <PlusIcon />
      {label}
    </Button>
  );
  const disabled = saving || busy;
  return (
    <article ref={article} className="min-w-0 scroll-mt-4 py-3">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 md:grid-cols-[minmax(0,1fr)_12rem_8rem_auto] lg:grid-cols-[minmax(0,1fr)_14rem_8rem_auto]">
        <div className="flex min-w-0 items-start gap-2">
          {count && !filtering ? (
            <Button
              size="icon"
              variant="ghost"
              className="size-7 shrink-0"
              aria-expanded={!collapsed}
              aria-label={t("Untertickets", "Sub-issues") + " · " + item.goal}
              onClick={toggle}
            >
              <ChevronRightIcon className={collapsed ? "" : "rotate-90"} />
            </Button>
          ) : (
            <span className="grid size-7 shrink-0 place-items-center text-muted-foreground">
              {item.epic || count ? <FolderIcon className="size-4" /> : <FileTextIcon className="size-4" />}
            </span>
          )}
          <div className="min-w-0">
            <h3>
              <button
                className="flex items-center gap-2 text-left font-medium [overflow-wrap:anywhere] hover:underline"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
              >
                {item.goal}
                <ChevronRightIcon
                  className={"size-4 shrink-0 text-muted-foreground " + (open ? "rotate-90" : "")}
                />
              </button>
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {(item.epic || count > 0) && <Badge variant="secondary">Epic · {count}</Badge>}
              {item.priority && <span>{item.priority}</span>}
              {item.links.map((l) => (
                <Reference
                  key={l.url}
                  url={l.url}
                  name={
                    l.number ? (l.kind === "pull" ? "PR " : "") + "#" + l.number : l.url.split("/").pop()!
                  }
                />
              ))}
              {item.owner && <span className="break-all">{item.owner}</span>}
              {!!tests.length && (
                <span className="inline-flex items-center gap-1">
                  <CheckSquareIcon className="size-3.5" />
                  {tests.filter((r) => r.result === "passed").length}/{tests.length}
                </span>
              )}
              {!!evidence.length && (
                <span className="inline-flex items-center gap-1">
                  <PaperclipIcon className="size-3.5" />
                  {evidence.length}
                </span>
              )}
              {chat.slice(-1).map((s) => (
                <Reference key={s.url} {...s} />
              ))}
              {draft && <span>{t("Entwurf", "Draft")}</span>}
            </div>
          </div>
        </div>
        <div className="col-span-2 grid min-w-0 grid-cols-2 gap-2 md:contents">
          <select
            aria-label={"Skill · " + item.goal}
            title={b.skill}
            onFocus={() => setChoosing(true)}
            onPointerDown={() => setChoosing(true)}
            onBlur={() => setChoosing(false)}
            className={select}
            disabled={disabled}
            value={b.skill}
            onChange={(e) => {
              const next = { ...edit, brief: { ...b, skill: e.target.value } };
              if (open || draft) setDraft(next);
              else void save(next);
            }}
          >
            <option value="">{t("Skill wählen", "Choose skill")}</option>
            <SkillOptions skills={choosing || skills.length <= 25 ? skills : []} selected={b.skill} />
          </select>
          <select
            aria-label={"Status · " + item.goal}
            className={select}
            disabled={disabled || !!draft}
            value={item.state}
            onChange={(e) => changeStatus(item, e.target.value)}
          >
            {states.map((s, i) => (
              <option key={s} value={s}>
                {
                  (locale === "de"
                    ? ["Offen", "In Arbeit", "Blockiert", "Erledigt"]
                    : ["Open", "In progress", "Blocked", "Done"])[i]
                }
              </option>
            ))}
          </select>
        </div>
        <div className="col-start-2 row-start-1 md:col-start-4">
          <WorkStateResume
            key={item.version}
            id={item.id}
            locale={locale}
            subject={item.goal}
            onPermissionDenied={denyAccess}
            handover
            disabled={!!draft || saving}
          />
        </div>
      </div>
      {open && (
        <form
          className="mt-3 grid min-w-0 gap-3 rounded-lg border bg-muted/20 p-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            void save(edit);
          }}
        >
          <fieldset disabled={disabled} className="grid min-w-0 gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <select
                className={select + " max-w-full sm:max-w-sm"}
                aria-label={t("Übergeordnet", "Parent")}
                value={edit.parentId ?? ""}
                onChange={(e) => setDraft({ ...edit, parentId: e.target.value || null })}
              >
                <option value="">{t("Oberste Ebene", "Top level")}</option>
                {parentCandidates().map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.goal}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={count > 0}
                  checked={edit.epic || count > 0}
                  onChange={(e) => setDraft({ ...edit, epic: e.target.checked })}
                />{" "}
                Epic
              </label>
              <a className="ml-auto underline" href={ticketUrl(item.id)} target="_blank" rel="noreferrer">
                {t("Ticket-Link", "Ticket link")}
              </a>
            </div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="grid min-w-0 gap-1">
                {t("Notizen & Auftrag", "Notes & task")}
                <Textarea
                  maxLength={8000}
                  value={b.notes}
                  onChange={(e) => patch({ notes: e.target.value })}
                />
              </label>
              <label className="grid min-w-0 gap-1">
                {t("Skill-Anweisung", "Skill instructions")}
                <Textarea
                  maxLength={3000}
                  value={b.instruction}
                  onChange={(e) => patch({ instruction: e.target.value })}
                />
              </label>
            </div>
            {item.checkpoint && (
              <div className="grid gap-1 break-words">
                <p>{item.checkpoint.lastVerifiedAction}</p>
                <p>{item.checkpoint.nextAction}</p>
                {(item.checkpoint.branch || item.checkpoint.commit) && (
                  <code className="break-all">
                    {[item.checkpoint.branch, item.checkpoint.commit].filter(Boolean).join(" · ")}
                  </code>
                )}
                {item.checkpoint.blockers.map((v, i) => (
                  <p key={i}>{v}</p>
                ))}
                {item.checkpoint.optionalMachineCheckoutHint && (
                  <code className="break-all">{item.checkpoint.optionalMachineCheckoutHint}</code>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              {evidence.map((url, i) => (
                <Reference key={url} url={url} name={t("Beleg ", "Evidence ") + (i + 1)} />
              ))}
              {chat.map((s, i) => (
                <Reference key={i} {...s} />
              ))}
            </div>
            <details open={b.tests.length > 0}>
              <summary className="cursor-pointer font-medium">
                {t("Abnahmetests", "Acceptance tests")} ·{" "}
                {b.tests.filter((test) => test.result === "passed").length}/{b.tests.length}
              </summary>
              {b.tests.map((test, i) => {
                const update = (diff: Partial<typeof test>) =>
                  patch({ tests: b.tests.map((r, j) => (i === j ? { ...test, ...diff } : r)) });
                return (
                  <div
                    key={i}
                    className="mt-2 grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 lg:grid-cols-[auto_minmax(0,1fr)_auto_auto_auto]"
                  >
                    <input
                      aria-label={t("Bestanden", "Passed") + " · " + test.title}
                      type="checkbox"
                      checked={test.result === "passed"}
                      onChange={(e) => update({ result: e.target.checked ? "passed" : "pending" })}
                    />
                    <Textarea
                      rows={1}
                      className="min-h-8 py-1 text-sm"
                      aria-label={"Test " + (i + 1)}
                      required
                      maxLength={500}
                      value={test.title}
                      onChange={(e) => update({ title: e.target.value.replace(/[\r\n]/g, " ") })}
                    />
                    <select
                      aria-label={"Phase " + (i + 1)}
                      className={select + " col-start-2 lg:col-start-auto"}
                      value={test.phase}
                      onChange={(e) => update({ phase: e.target.value as typeof test.phase })}
                    >
                      {["local", "dev", "pre-dev", "staging", "acceptance"].map((p, j) => (
                        <option key={p} value={p}>
                          {[t("Lokal", "Local"), "Dev", "Pre-Dev", "Staging", t("Abnahme", "Acceptance")][j]}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={t("Ergebnis ", "Result ") + (i + 1)}
                      className={select}
                      value={test.result}
                      onChange={(e) => update({ result: e.target.value as typeof test.result })}
                    >
                      {["pending", "passed", "failed"].map((v, j) => (
                        <option key={v} value={v}>
                          {[t("Offen", "Pending"), t("Bestanden", "Passed"), t("Fehler", "Failed")][j]}
                        </option>
                      ))}
                    </select>
                    <div className="col-start-3 row-start-1 lg:col-start-auto lg:row-start-auto">
                      {remove(t("Test entfernen", "Remove test"), () =>
                        patch({ tests: b.tests.filter((_, j) => i !== j) }),
                      )}
                    </div>
                  </div>
                );
              })}
              {b.tests.length < 60 &&
                add(t("Test hinzufügen", "Add test"), () =>
                  patch({ tests: [...b.tests, { title: "", phase: "acceptance", result: "pending" }] }),
                )}
            </details>
            <details>
              <summary className="cursor-pointer font-medium">
                {t("Belege & Sessions", "Evidence & sessions")}
              </summary>
              <p className="my-2 text-xs text-muted-foreground">
                {t(
                  "Gemeinsam sichtbar. HTTPS ohne Parameter oder lokaler Pfad, z. B. m1:/work/bericht.png",
                  "Shared with ticket readers. HTTPS without queries or local path such as m1:/work/report.png",
                )}
              </p>
              {b.evidence.map((v, i) => (
                <div className="mb-1 flex gap-2" key={i}>
                  <Input
                    required
                    aria-label={t("Beleg ", "Evidence ") + (i + 1)}
                    value={v}
                    onChange={(e) =>
                      patch({ evidence: b.evidence.map((r, j) => (j === i ? e.target.value : r)) })
                    }
                  />
                  {remove(t("Beleg entfernen", "Remove evidence"), () =>
                    patch({ evidence: b.evidence.filter((_, j) => i !== j) }),
                  )}
                </div>
              ))}
              {b.evidence.length < 30 &&
                add(t("Beleg hinzufügen", "Add evidence"), () => patch({ evidence: [...b.evidence, ""] }))}
              {b.sessions.map((session, i) => {
                const update = (diff: Partial<typeof session>) =>
                  patch({ sessions: b.sessions.map((r, j) => (i === j ? { ...session, ...diff } : r)) });
                return (
                  <div key={i} className="mb-1 flex gap-2">
                    <Input
                      className="w-28"
                      required
                      maxLength={100}
                      aria-label={"Agent " + (i + 1)}
                      placeholder="Claude · M1"
                      value={session.name}
                      onChange={(e) => update({ name: e.target.value })}
                    />
                    <Input
                      aria-label={"Session " + (i + 1)}
                      required
                      placeholder="https://…"
                      value={session.url}
                      onChange={(e) => update({ url: e.target.value })}
                    />
                    {remove(t("Session entfernen", "Remove session"), () =>
                      patch({ sessions: b.sessions.filter((_, j) => i !== j) }),
                    )}
                  </div>
                );
              })}
              {b.sessions.length < 12 &&
                add(t("Session hinzufügen", "Add session"), () =>
                  patch({ sessions: [...b.sessions, { name: "", url: "" }] }),
                )}
            </details>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {draft ? (
                <>
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => {
                      setDraft(null);
                      setError("");
                    }}
                  >
                    {t("Verwerfen", "Discard")}
                  </Button>
                  <Button>{t("Speichern", "Save")}</Button>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {t("Gespeichert", "Saved")} · {new Date(item.updatedAt).toLocaleString(locale)}
                </span>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </article>
  );
}
