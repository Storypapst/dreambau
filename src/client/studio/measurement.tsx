import { useEffect, useState } from "react";
import { api } from "@/api";
import { Activity, CircleCheck, CircleAlert } from "lucide-react";

type Sample = {
  measuredAt: number;
  before: number | null;
  after: number;
  sizes: (number | null)[];
  changes: { index: number; archived: boolean; confirmed: boolean }[];
};
type Result = {
  desktop: { appliedAt: number; sample: Sample | null } | null;
  paired: boolean;
  version: number;
  measurement: Sample | null;
};
type Estimate = { version: number; name: string; delta: number | null };

export function useMeasurement(url: string, version: number | undefined) {
  const [result, set] = useState<Result>();
  const [estimate, preview] = useState<Estimate>();
  const [slow, delay] = useState(false);
  useEffect(() => {
    if (!url || !version) return;
    const ctrl = new AbortController();
    const timeout = setTimeout(() => delay(true), 45000);
    delay(false);
    let timer: ReturnType<typeof setTimeout>;
    const start = Date.now();
    async function poll() {
      let interval = Date.now() - start > 45000 ? 10000 : 1800;
      if (document.hidden) {
        timer = setTimeout(poll, 5000);
        return;
      }
      try {
        const data = await api<Result>(url, {
          signal: ctrl.signal,
          cache: "no-store",
        });
        if (ctrl.signal.aborted) return;
        set(data);
        if (data.version !== version) {
          clearTimeout(timeout);
          return;
        }
        if (!data.paired) interval = 30000;
        if (data.desktop) {
          clearTimeout(timeout);
          interval = data.desktop?.sample ? 15000 : 4000;
        }
      } catch {
        if (ctrl.signal.aborted) return;
      }
      timer = setTimeout(poll, interval);
    }
    void poll();
    return () => {
      ctrl.abort();
      clearTimeout(timeout);
      clearTimeout(timer);
    };
  }, [url, version]);
  const saving = !!estimate && estimate.version === (version ?? 0) + 1;
  return {
    paired: result?.paired === true,
    desktop: !saving && result?.version === version ? result?.desktop : null,
    sample: !saving && result?.version === version ? result?.measurement : null,
    stale: !!result && result.version > (version ?? 0),
    slow,
    estimate: saving || estimate?.version === version ? estimate : null,
    preview,
  };
}

export function Measurement({
  state,
  skills,
  de,
}: {
  state: ReturnType<typeof useMeasurement>;
  skills: { name: string; group: string }[];
  de: boolean;
}) {
  const { sample: cli, estimate: e, slow, stale, desktop } = state;
  const s = desktop?.sample;
  const tr = (a: string, b: string) => (de ? a : b);
  const fmt = (n: number) => n.toLocaleString(de ? "de-DE" : "en-US");
  const delta = (n: number) =>
    n > 0
      ? tr(fmt(n) + " Token gespart", fmt(n) + " tokens saved")
      : n < 0
        ? tr(fmt(-n) + " Token mehr", fmt(-n) + " more tokens")
        : tr("0 Token Änderung", "0 token change");
  const changed = s?.changes.length;
  const ok = s?.changes.every((c) => c.confirmed);
  const warn = stale || (!desktop && slow) || (s && !ok);
  const Icon = warn ? CircleAlert : s ? CircleCheck : Activity;
  const title = stale
    ? tr("Neuere Version · bitte neu laden", "Newer version · reload")
    : s
      ? changed
        ? ok
          ? tr("Desktop bestätigt", "Desktop confirmed")
          : tr("Desktop geprüft", "Desktop checked")
        : tr("Desktop gemessen", "Desktop measured")
      : desktop
        ? tr("Neuen Desktop-Chat starten", "Start a new Desktop chat")
        : slow
          ? tr("Mac noch nicht bestätigt", "Waiting for Mac")
          : tr("Mac synchronisiert …", "Syncing Mac …");
  return (
    <section className="receipt" role="status" aria-live="polite">
      <div className="line">
        <b className={warn ? "warn" : s ? "done" : ""}>
          <Icon size={16} />
          {title}
        </b>
        {s && !!changed && (
          <strong>
            {s.before === null
              ? tr("Kein eindeutiger Vergleich", "No comparable baseline")
              : delta(s.before - s.after)}
          </strong>
        )}
        {!s && !stale && e && (
          <strong>
            {e.name} ·{" "}
            {e.delta === null
              ? tr("Messung ausstehend", "Awaiting measurement")
              : tr("Schätzung", "Estimate") + " · " + delta(e.delta)}
          </strong>
        )}
        {s && (
          <span>
            {s.before !== null && !!changed ? fmt(s.before) + " → " : ""}
            {fmt(s.after)} Token ·{" "}
            {new Date(s.measuredAt).toLocaleString(de ? "de-DE" : "en-US")}
          </span>
        )}
      </div>
      {s && !!changed && (
        <div>
          {s.changes.map((c) => {
            const x = skills[c.index];
            return (
              x && (
                <span key={c.index}>
                  {x.group} / {x.name} ·{" "}
                  {s.sizes[c.index] == null
                    ? tr("Pfad unbekannt", "Unknown path")
                    : s.sizes[c.index] === 0
                      ? tr("nicht im Startkatalog", "absent from startup")
                      : tr("im Startkatalog", "in startup")}
                  {!c.confirmed &&
                    s.sizes[c.index] != null &&
                    (s.sizes[c.index] === 0) !== c.archived &&
                    tr(" · Änderung nicht übernommen", " · not applied")}
                </span>
              )
            );
          })}
        </div>
      )}
      <small>
        {!s && desktop
          ? tr(
              "Öffne in der Codex-Desktop-App einen neuen Chat im selben Projekt und sende eine Nachricht. Die Anzeige aktualisiert sich automatisch.",
              "Open a new Codex Desktop chat in the same project and send a message. This view updates automatically.",
            )
          : s
            ? tr(
                "Mac-weit · erster Skill-Katalog im Desktop-Chat · o200k_base. Vergleich nur im selben Projekt.",
                "Mac-wide · first Desktop chat catalog · o200k_base. Comparison within the same project only.",
              )
            : tr(
                "Warte auf den Abgleich. Erst danach einen neuen Desktop-Chat öffnen.",
                "Wait for sync before opening a new Desktop chat.",
              )}
      </small>
      {cli && (
        <details>
          <summary>
            {tr("CLI separat", "CLI separately")} · {fmt(cli.after)} Token
          </summary>
          <small>
            {tr(
              "Unabhängige Messung der Kommandozeile",
              "Independent command line measurement",
            )}{" "}
            · {new Date(cli.measuredAt).toLocaleString(de ? "de-DE" : "en-US")}
          </small>
          {cli.before !== null && cli.changes.length > 0 && (
            <div>
              {fmt(cli.before)} → {fmt(cli.after)} ·{" "}
              {delta(cli.before - cli.after)}
            </div>
          )}
          {cli.changes.map((c) => (
            <div key={c.index}>
              {skills[c.index]?.name} ·{" "}
              {c.confirmed
                ? tr("CLI bestätigt", "CLI confirmed")
                : tr("CLI nicht bestätigt", "CLI unconfirmed")}
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
