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
type Result = { paired: boolean; version: number; measurement: Sample | null };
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
      try {
        const data = await api<Result>(url, {
          signal: ctrl.signal,
          cache: "no-store",
        });
        if (ctrl.signal.aborted) return;
        set(data);
        if (!data.paired || data.version !== version || data.measurement) {
          clearTimeout(timeout);
          return;
        }
      } catch {
        if (ctrl.signal.aborted) return;
      }
      timer = setTimeout(poll, Date.now() - start > 45000 ? 10000 : 1800);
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
  const { sample: s, estimate: e, slow, stale } = state;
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
  const warn = stale || (!s && slow) || (s && !ok);
  const Icon = warn ? CircleAlert : s ? CircleCheck : Activity;
  const title = stale
    ? tr(
        "Neuere Version vorhanden · bitte neu laden",
        "Newer version available · reload",
      )
    : s
      ? changed
        ? ok
          ? tr("Codex CLI bestätigt", "Codex CLI confirmed")
          : tr("Übernahme nicht bestätigt", "Change unconfirmed")
        : tr("Codex CLI gemessen", "Codex CLI measured")
      : slow
        ? tr(
            "Keine Bestätigung · prüfe weiter",
            "No confirmation · still checking",
          )
        : tr("Warte auf Codex CLI", "Waiting for Codex CLI");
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
                  {c.confirmed
                    ? c.archived
                      ? tr("nicht im Startkatalog", "absent from startup")
                      : tr("im Startkatalog", "in startup")
                    : tr(
                        "Zielzustand ungeprüft oder abweichend",
                        "unverified or different state",
                      )}{" "}
                </span>
              )
            );
          })}
        </div>
      )}
      <small>
        {tr(
          "Skill-Katalog bei einem neuen CLI-Start · Desktop separat ungeprüft. Laufende Chats bleiben unverändert.",
          "Skill catalog on a fresh CLI start · Desktop unverified. Existing chats are unchanged.",
        )}
      </small>
    </section>
  );
}
