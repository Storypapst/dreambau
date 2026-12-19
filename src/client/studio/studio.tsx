import { Measurement, useMeasurement } from "./measurement";
import { onDemandGroups, isActive } from "./selection";
import { useEffect, useState } from "react";
import {
  Archive,
  Brain,
  Check,
  Copy,
  GripVertical,
  Hand,
  Layers,
  LockKeyhole,
  Plus,
  Power,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Tiktoken } from "js-tiktoken/lite";
import ranks from "js-tiktoken/ranks/o200k_base";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { HumanUser } from "@/types";
import script from "./catalog.py?raw";
import "./studio.css";

const enc = new Tiktoken(ranks);
const modes = ["always", "auto", "manual", "archive"] as const;
type Mode = (typeof modes)[number];
type Skill = {
  name: string;
  group: string;
  mode: Mode;
  tokens: number;
  start: number | null;
  uses: number | null;
};
type Inventory = {
  date: string;
  catalog: number | null;
  rules: number | null;
  skills: Skill[];
  repos: {
    name: string;
    branch: string;
    agents: number | null;
    claude: number | null;
    config: boolean;
    cloud: boolean;
  }[];
};
type Workspace = {
  version: number;
  inventory: Inventory | null;
  history: { title: string; text: string; at: string }[];
};
type Member = {
  id: string;
  name: string;
  skills: string[];
  version: number;
  confirmed: string | null;
};
type Props = { user: HumanUser; locale: string; passkey: boolean };
const key = (s: Skill) => s.group + "/" + s.name;
const fmt = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("de-DE");
const sum = (a: Skill[], field: "start" | "tokens") =>
  a.reduce((n, x) => n + (x[field] ?? 0), 0);
function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export default function Studio({ user, locale, passkey }: Props) {
  const [p, P] = useState(
      user.projects.find(
        (id) => id === new URLSearchParams(location.search).get("project"),
      ) ?? user.projects[0],
    ),
    [scope, S] = useState("private");
  const de = locale === "de";
  return (
    <div className="studio">
      <header>
        <a href="/testmails/">
          <Layers />
          Dreambau
        </a>
        <strong>{de ? "Kontextstudio" : "Context studio"}</strong>
        <span className="grow" />
        <b>{user.name}</b>
        <select
          aria-label={de ? "Bereich" : "Profile"}
          value={scope}
          onChange={(e) => S(e.target.value)}
        >
          <option value="private">{de ? "Privat" : "Private"}</option>
          <option value="test">Test</option>
          <option value="team">Team</option>
        </select>
        <select
          aria-label={de ? "Projekt" : "Project"}
          value={p}
          onChange={(e) => {
            P(e.target.value as typeof p);
            const url = new URL(location.href);
            url.searchParams.set("project", e.target.value);
            history.replaceState(null, "", url);
          }}
        >
          {user.projects.map((x) => (
            <option key={x} value={x}>
              {x.toUpperCase()}
            </option>
          ))}
        </select>
      </header>
      {p ? (
        <Board
          key={p + scope}
          passkey={passkey}
          user={user}
          locale={locale}
          p={p}
          scope={scope}
        />
      ) : (
        <p>{de ? "Kein Projektzugriff" : "No project access"}</p>
      )}
    </div>
  );
}
function Board({
  passkey,
  user,
  locale,
  p,
  scope,
}: Props & { p: string; scope: string }) {
  const tr = (de: string, en: string) => (locale === "de" ? de : en);
  const [ws, W] = useState<Workspace>(),
    [team, T] = useState<Member[]>(),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [tab, V] = useState(0),
    [filter, F] = useState(""),
    [search, Q] = useState(""),
    [sort, R] = useState("uses"),
    [selected, A] = useState<string[]>([]),
    [title, H] = useState("Prompt"),
    [body, D] = useState(""),
    [manual, M] = useState("");
  const base = "/context-studio/" + p + "/" + scope;
  const eligible = p === "oriso" && scope === "private" && !!ws?.inventory;
  const live = useMeasurement(
    eligible ? base + "/measurement" : "",
    ws?.version,
  );
  const paired = eligible && live.paired;
  const problem = tr(
    "Zugriff oder Speichern fehlgeschlagen. Prüfe das Dateiformat und lade bei Konflikten neu.",
    "Access or save failed. Check the file format and reload if another edit was saved.",
  );
  useEffect(() => {
    let alive = true;
    api<Workspace | Member[]>(base)
      .then((x) => {
        if (!alive) return;
        if (Array.isArray(x)) T(x);
        else {
          W(x);
          if (x.history[0]) {
            H(x.history[0].title);
            D(x.history[0].text);
          }
        }
      })
      .catch(() => {
        if (alive) E(problem);
      });
    return () => {
      alive = false;
    };
  }, [base, problem]);
  async function send(payload: object, confirm = false) {
    if (busy) return;
    B(true);
    E("");
    try {
      if (scope === "team") {
        await api(base + (confirm ? "/confirm" : ""), {
          method: confirm ? "POST" : "PUT",
          body: JSON.stringify(payload),
        });
        T(await api<Member[]>(base));
      } else
        W(
          await api<Workspace>(base, {
            method: "PUT",
            body: JSON.stringify({ version: ws?.version, ...payload }),
          }),
        );
      toast.success(tr("Gespeichert", "Saved"));
    } catch {
      live.preview(undefined);
      E(problem);
    } finally {
      B(false);
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(tr("Kopiert", "Copied"));
    } catch {
      M(text);
    }
  }
  const info = ws?.inventory,
    all = info?.skills ?? [],
    measured = live.sample,
    catalog = measured?.after ?? info?.catalog,
    displayed = measured
      ? all.map((x, i) => ({ ...x, start: measured.sizes[i] ?? null }))
      : all,
    active = displayed.filter((x) =>
      isActive(x.mode, selected.includes(key(x))),
    );
  const inactive = displayed.filter(
    (x) => !isActive(x.mode, selected.includes(key(x))),
  );
  const choices = [
    tr("Immer laden", "Always"),
    tr("KI entscheidet", "AI decides"),
    tr("Nur auf Aufruf", "On request"),
    tr("Archiv", "Archive"),
  ];
  const pages = [
    "Skills",
    "Prompts",
    tr("Kontext", "Context"),
    ...(p === "oriso" ? ["Repos"] : []),
    tr("Import & CLI", "Import & CLI"),
  ];
  const status = error && <p role="alert">{error}</p>;
  if (scope === "team")
    return (
      <main>
        <h1>
          <Users />
          {passkey && user.role === "admin"
            ? tr("Skill-Sets im Team", "Team skill sets")
            : tr("Meine Arbeitsskills", "My work skills")}
        </h1>
        <p>
          {tr(
            "Die Projektleitung sieht Zuweisungen und persönliche Bestätigungen. Diese bestätigen den Erhalt, keine Installation. Private Prompts und Tests bleiben getrennt.",
            "Project admins see assignments and acknowledgements of receipt. This does not verify installation. Private prompts and tests stay separate.",
          )}
        </p>
        {status}
        {!passkey && user.role === "admin" && (
          <p>
            {tr(
              "Für die Teamverwaltung bitte mit Passkey anmelden.",
              "Sign in with a passkey to manage team assignments.",
            )}
          </p>
        )}
        {team?.map((m) => (
          <article key={m.id + m.version}>
            <div className="line">
              <strong>{m.name}</strong>
              <span className="grow" />
              <small>
                {m.confirmed
                  ? tr("Bestätigt", "Confirmed") +
                    " · " +
                    new Date(m.confirmed).toLocaleString()
                  : tr("Unbestätigt", "Unconfirmed")}
              </small>
            </div>
            {passkey && user.role === "admin" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const skills = String(
                    new FormData(e.currentTarget).get("skills"),
                  )
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean);
                  void send({ member: m.id, version: m.version, skills });
                }}
              >
                <label>
                  {tr(
                    "Skill-Namen, durch Komma getrennt",
                    "Skill names, comma separated",
                  )}
                  <Input
                    name="skills"
                    defaultValue={m.skills.join(", ")}
                    maxLength={2000}
                  />
                </label>
                <Button disabled={busy}>
                  {tr("Zuweisung speichern", "Save assignment")}
                </Button>
              </form>
            ) : (
              <p>{m.skills.join(", ") || "—"}</p>
            )}
            {m.id === user.id && m.skills.length > 0 && !m.confirmed && (
              <Button
                disabled={busy}
                onClick={() => send({ version: m.version }, true)}
              >
                {tr("Erhalt bestätigen", "Confirm receipt")}
              </Button>
            )}
          </article>
        ))}
      </main>
    );
  if (!ws) return <main>{status || "…"}</main>;
  function move(id: string, mode: Mode) {
    if (!info || busy || !all.some((s) => key(s) === id)) return;
    const skill = displayed.find((x) => key(x) === id)!;
    if (skill.mode === mode) return;
    if (paired && (mode === "archive" || skill.mode === "archive")) {
      const cost =
        mode === "archive"
          ? skill.start
          : all.find((x) => key(x) === id)?.start;
      live.preview({
        version: ws!.version + 1,
        name: skill.name,
        delta:
          cost == null || (!cost && mode !== "archive")
            ? null
            : mode === "archive"
              ? cost
              : -cost,
      });
    }
    A(selected.filter((k) => k !== id));
    void send({
      kind: "inventory",
      inventory: {
        ...info,
        skills: all.map((s) => (key(s) === id ? { ...s, mode } : s)),
      },
    });
  }
  async function upload(file?: File) {
    if (!file || busy) return;
    try {
      if (file.size > 262144) throw Error();
      const inventory = JSON.parse(await file.text(), (field, value) => {
        if (
          !field ||
          /^\d+$/.test(field) ||
          [
            "date",
            "rules",
            "catalog",
            "skills",
            "repos",
            "name",
            "group",
            "mode",
            "uses",
            "tokens",
            "start",
            "agents",
            "claude",
            "branch",
            "cloud",
            "config",
          ].includes(field)
        )
          return value;
        throw Error();
      }) as Inventory;
      if (!Array.isArray(inventory.skills) || !Array.isArray(inventory.repos))
        throw Error();
      if (p !== "oriso") inventory.repos = [];
      if (
        !window.confirm(
          tr(
            "Eigene Metadaten importieren? Vorhandene Ladearten bleiben für gleichnamige Einträge erhalten. Fehlende Einträge entfallen.",
            "Import your metadata? Existing preferences for matching skills are preserved. Missing entries will be removed.",
          ) +
            " " +
            inventory.skills.length +
            " Skills · " +
            p +
            " · " +
            scope,
        )
      )
        return;
      inventory.skills = inventory.skills.map((s) => ({
        ...s,
        mode: all.find((x) => key(x) === key(s))?.mode ?? s.mode,
      }));
      A([]);
      await send({ kind: "inventory", inventory });
    } catch {
      E(problem);
    }
  }
  const filtered = displayed
    .filter(
      (x) =>
        (!filter || x.mode === filter) &&
        key(x).toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "uses"
          ? (b.uses ?? 0) - (a.uses ?? 0)
          : b.tokens - a.tokens,
    );
  const groups = [...new Set(filtered.map((x) => x.group))].sort((a, b) =>
    a === "Matt Pocock" ? -1 : b === "Matt Pocock" ? 1 : a.localeCompare(b),
  );
  const audit = tr(
    "Prüfe für " +
      p +
      " Startkatalog, AGENTS.md, Prompt und gelesene Skills getrennt. Nenne Messmethode, unbekannte Werte und drei Einsparungen. Keine Dateien ändern oder fremde Chats lesen.",
    "Audit " +
      p +
      " catalog, AGENTS.md, prompt and skill reads separately. Report method, unknowns and three savings. Never edit files or read other users’ chats.",
  );
  const launch = [
    p,
    title,
    body,
    tr(
      "Nur für diese Sitzung aktivieren, soweit verfügbar",
      "Activate for this session where available",
    ),
    ...active.map(key),
    tr(
      "Nur bei Bedarf aus dieser Auswahl automatisch laden",
      "Allow on demand from this selection",
    ),
    ...onDemandGroups(all, active),
    tr(
      "Alle anderen optionalen Skills erst nach ausdrücklichem Auftrag. Keine archivierten Skills aktivieren. Geltende Regeln bleiben verbindlich.",
      "Other optional skills require an explicit request. Do not activate archived skills. Respect applicable instructions.",
    ),
  ].join("\n");
  const cli =
    "python3 -m pip install tiktoken\npython3 ~/Downloads/catalog.py" +
    (p === "oriso" ? ' --oriso "$HOME/ORISO"' : "") +
    ' --out "context-$(date +%s).json"';
  const setup = (
    <article>
      <h2>{tr("Katalog vom eigenen Gerät", "Catalog from this device")}</h2>
      <p>
        {tr(
          "Lade den Scanner herunter und führe ihn im Terminal aus. Prüfe die JSON-Datei vor dem Import. Sie enthält Namen, Größen und Regelmerkmale. Pfade, Chats und Skill-Texte bleiben lokal.",
          "Download the scanner and run it in a terminal. Review the JSON before import. It includes names, sizes and rule indicators. Paths, chats and skill bodies stay local.",
        )}
      </p>
      <div className="line">
        <Button
          variant="outline"
          onClick={() => download("catalog.py", script)}
        >
          1 · catalog.py ↓
        </Button>
        <Button variant="outline" onClick={() => copy(cli)}>
          <Copy />2 · {tr("Befehl kopieren", "Copy command")}
        </Button>
      </div>
      <pre>{cli}</pre>
      <small>
        {tr(
          "Standard ist der jüngste lokale Codex-Chat. Optional zählt --usage-days 14 Chats mit Lesehinweisen. --session DATEI wählt ein bestimmtes Protokoll.",
          "Defaults to the latest local Codex chat. Add --usage-days 14 for chat read hints or --session FILE for a specific log.",
        )}
      </small>
      <label>
        3 · JSON {tr("importieren", "import")}
        <Input
          type="file"
          accept=".json"
          disabled={busy}
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {info && (
        <Button
          variant="outline"
          onClick={() =>
            download("context.json", JSON.stringify(info, null, 2))
          }
        >
          {tr("Metadaten sichern", "Export metadata")}
        </Button>
      )}
    </article>
  );
  return (
    <main>
      <div className="line">
        <h1>{pages[tab]}</h1>
        <span className="grow" />
        <LockKeyhole size={15} />
        <small>
          {tr("Nur für dich", "Only you")} · {scope}
        </small>
      </div>
      <nav>
        {pages.map((x, j) => (
          <Button
            key={x}
            variant={tab === j ? "default" : "outline"}
            size="sm"
            onClick={() => {
              V(j);
              M("");
            }}
          >
            {x}
          </Button>
        ))}
      </nav>
      {status}
      {manual && (
        <Textarea
          aria-label="Copy"
          readOnly
          value={manual}
          onFocus={(e) => e.target.select()}
        />
      )}
      {(tab === 0 || tab === 2) && info && (
        <div className="budget">
          {[
            [
              measured
                ? tr("Startkatalog · CLI", "Startup catalog · CLI")
                : tr("Startkatalog · Import", "Startup catalog · import"),
              catalog,
            ],
            [
              tr("Davon inaktive Einträge", "Inactive entries within it"),
              catalog == null ? null : sum(inactive, "start"),
            ],
            [
              tr("Aktive Volltexte · Vorschau", "Active bodies · preview"),
              sum(active, "tokens"),
            ],
          ].map(([label, n]) => (
            <div key={label}>
              <small>{label}</small>
              <strong>{fmt(n as number | null)} Token</strong>
            </div>
          ))}
        </div>
      )}
      {paired && (tab === 0 || tab === 2) && (
        <Measurement state={live} skills={all} de={locale === "de"} />
      )}
      {tab === 0 &&
        (!info ? (
          setup
        ) : (
          <>
            <div className="modes">
              {modes.map((m, j) => {
                const a = displayed.filter((x) => x.mode === m),
                  Icon = [Power, Brain, Hand, Archive][j];
                return (
                  <button
                    key={m}
                    aria-pressed={filter === m}
                    onClick={() => F(filter === m ? "" : m)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      move(e.dataTransfer.getData("application/x-skill"), m);
                    }}
                  >
                    <b>
                      <Icon size={16} />
                      {choices[j]} · {a.length}
                    </b>
                    <strong>
                      {fmt(catalog == null ? null : sum(a, "start"))}{" "}
                      {tr("im Katalog", "in catalog")}
                    </strong>
                    <small>
                      {fmt(sum(a, "tokens"))}{" "}
                      {tr("bei allen Volltexten", "all full texts")}
                    </small>
                  </button>
                );
              })}
            </div>
            <div className="columns">
              <article>
                <div className="line">
                  <Input
                    type="search"
                    aria-label="Filter"
                    placeholder={tr(
                      "Skill oder Gruppe suchen",
                      "Search skills or groups",
                    )}
                    value={search}
                    onChange={(e) => Q(e.target.value)}
                  />
                  <select
                    aria-label="Sort"
                    value={sort}
                    onChange={(e) => R(e.target.value)}
                  >
                    <option value="uses">Chats</option>
                    <option value="tokens">Token</option>
                    <option value="name">Name</option>
                  </select>
                </div>
                <small>
                  {filtered.length} Skills · Chats ·{" "}
                  {tr("Start / Volltext", "Start / Full text")} · {info.date}
                </small>
                {groups.map((g, j) => {
                  const a = filtered.filter((x) => x.group === g);
                  return (
                    <details key={g} open={!!search || j === 0}>
                      <summary>
                        {g} · {a.length}
                      </summary>
                      {a.map((x) => (
                        <div
                          className="skill"
                          key={key(x)}
                          draggable
                          onDragStart={(e) =>
                            e.dataTransfer.setData(
                              "application/x-skill",
                              key(x),
                            )
                          }
                        >
                          <GripVertical size={16} />
                          <b>{x.name}</b>
                          <span>{fmt(x.uses)}</span>
                          <code>
                            {fmt(x.start)} / {fmt(x.tokens)}
                          </code>
                          <select
                            aria-label={x.name}
                            value={x.mode}
                            disabled={busy}
                            onChange={(e) =>
                              move(key(x), e.target.value as Mode)
                            }
                          >
                            {modes.map((m, i) => (
                              <option value={m} key={m}>
                                {choices[i]}
                              </option>
                            ))}
                          </select>
                          <Button
                            size="icon-sm"
                            variant="outline"
                            aria-label={tr("Sitzung ", "Session ") + x.name}
                            disabled={
                              busy ||
                              x.mode === "always" ||
                              x.mode === "archive"
                            }
                            onClick={() =>
                              A(
                                active.includes(x)
                                  ? selected.filter((k) => k !== key(x))
                                  : [...selected, key(x)],
                              )
                            }
                          >
                            {active.includes(x) ? (
                              <Check />
                            ) : x.mode === "archive" ? (
                              <Archive />
                            ) : (
                              <Plus />
                            )}
                          </Button>
                        </div>
                      ))}
                    </details>
                  );
                })}
              </article>
              <aside>
                <article>
                  <h2>
                    {tr("Diese Sitzung", "This session")} · {active.length}
                  </h2>
                  {active.map((x) => (
                    <p key={key(x)}>
                      {x.name} · {fmt(x.tokens)}
                    </p>
                  ))}
                  <p>
                    {tr(
                      "＋ nimmt einen Skill in den Auftrag auf. ✓ entfernt ihn. Ziehe eine Zeile auf eine Karte, um die Ladeart zu speichern. Archivieren löscht keine Datei.",
                      "＋ adds a skill to the task. ✓ removes it. Drop a row on a card to save its mode. Archiving keeps the file.",
                    )}
                  </p>
                  <Button onClick={() => V(1)}>
                    {tr("Zum Auftrag", "Open prompt")}
                  </Button>
                </article>
                <article>
                  <small>
                    {tr(
                      "Die Auswahl gilt für den kopierten Auftrag. Das Archiv wirkt auf gekoppelten Macs für neue Starts. Chats sind optionale Lesehinweise je Name, keine Ausführungszahlen.",
                      "Selection applies to the copied prompt. Archives affect new starts on paired Macs. Chats are optional read hints by name, not execution counts.",
                    )}
                  </small>
                </article>
              </aside>
            </div>
          </>
        ))}
      {tab === 1 && (
        <div className="columns">
          <article>
            <label>
              {tr("Titel", "Title")}
              <Input
                maxLength={100}
                value={title}
                onChange={(e) => H(e.target.value)}
              />
            </label>
            <label>
              Prompt
              <Textarea
                rows={9}
                maxLength={8000}
                value={body}
                onChange={(e) => D(e.target.value)}
              />
            </label>
            <small>
              {enc.encode(body, [], []).length} Token ·{" "}
              {tr(
                "Keine Zugangsdaten eintragen.",
                "Do not include credentials.",
              )}
            </small>
            <div className="line">
              <Button
                disabled={busy || !title.trim() || !body.trim()}
                onClick={() => send({ kind: "prompt", title, text: body })}
              >
                {tr("Version speichern", "Save version")}
              </Button>
              <Button variant="outline" onClick={() => copy(launch)}>
                <Copy />
                {tr("Auftrag kopieren", "Copy task")}
              </Button>
            </div>
            <details>
              <summary>{tr("Auftrag prüfen", "Preview task")}</summary>
              <pre>{launch}</pre>
            </details>
          </article>
          <aside>
            <article>
              <h2>{tr("Letzte 50 Versionen", "Last 50 versions")}</h2>
              <p>
                {tr(
                  "Zum Wiederherstellen auswählen und erneut speichern.",
                  "Select a version and save it again to restore.",
                )}
              </p>
              {ws.history.map((x) => (
                <button
                  key={x.at}
                  className="revision"
                  onClick={() => {
                    H(x.title);
                    D(x.text);
                  }}
                >
                  {x.title} · {new Date(x.at).toLocaleString()}
                </button>
              ))}
              {!!ws.history.length && (
                <Button
                  variant="outline"
                  onClick={() =>
                    download(
                      "prompts.json",
                      JSON.stringify(ws.history, null, 2),
                    )
                  }
                >
                  {tr("Verlauf sichern", "Export history")}
                </Button>
              )}
            </article>
          </aside>
        </div>
      )}
      {tab === 2 && (
        <article>
          <h2>{tr("Was sieht die KI?", "What does the AI see?")}</h2>
          <p>
            {tr(
              "Kontext umfasst Anweisungen, Katalog, gelesene Dateien, Prompt, Verlauf und Werkzeugausgaben. Ein gekoppelter Mac misst den CLI-Katalog nach der Änderung. Die Vorschau zeigt nur ausgewählte Volltexte. Fehlende Messungen erscheinen als Strich.",
              "Context includes instructions, catalog, files read, prompt, history and tool output. A paired Mac measures the CLI catalog after the change. Preview counts selected bodies only. Missing measurements show a dash.",
            )}
          </p>
          <p>AGENTS.md · {fmt(info?.rules)} Token</p>
          <p>Prompt · {enc.encode(body, [], []).length} Token</p>
          <p>
            {tr(
              "Verlauf und Werkzeuge · unbekannt",
              "History and tools · unknown",
            )}{" "}
            · o200k_base
          </p>
          <pre>{audit}</pre>
          <Button onClick={() => copy(audit)}>
            <Copy />
            {tr("Prüfauftrag kopieren", "Copy audit prompt")}
          </Button>
        </article>
      )}
      {pages[tab] === "Repos" && (
        <article>
          <h2>ORISO · {info?.repos.length ?? 0} Repos</h2>
          <p>
            {tr(
              "Lokale Dateien in Token. Cloud bezeichnet eine Erwähnung im Text. Prüfe abweichende Branch-Vorgaben vor der Arbeit.",
              "Local file sizes in tokens. Cloud indicates a text mention. Check conflicting branch rules before starting.",
            )}
          </p>
          {info?.repos.map((r) => (
            <details key={r.name}>
              <summary>
                {r.name} · AGENTS.md {fmt(r.agents)}{" "}
                {r.branch === "pre-dev" ? "⚠ pre-dev" : ""}
              </summary>
              <p>
                CLAUDE.md · {fmt(r.claude)}　 .claude/ {r.config ? "✓" : "—"}　
                Cloud {r.cloud ? "✓" : "—"}　 Branch · {r.branch}
              </p>
            </details>
          ))}
        </article>
      )}
      {tab === pages.length - 1 && setup}
    </main>
  );
}
