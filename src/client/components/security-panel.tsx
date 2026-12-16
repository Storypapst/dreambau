import { useState } from "react";
import { CheckIcon, CopyIcon, ShieldCheckIcon } from "lucide-react";
import type { SecurityRegister } from "@/coordination-client";
import type { Locale } from "@/i18n";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Input } from "./ui/input";

export function CopyPrompt({
  locale,
  prompt,
  retro = false,
}: {
  locale: Locale;
  prompt: string;
  retro?: boolean;
}) {
  const [result, setResult] = useState<{ value: string; copied: boolean }>();
  const de = locale === "de";
  const copied = result?.value === prompt && result.copied;
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setResult({ value: prompt, copied: true });
    } catch {
      setResult({ value: prompt, copied: false });
    }
  }
  return (
    <div>
      <Button size="sm" variant={retro ? "default" : "outline"} onClick={copy} disabled={!prompt}>
        {copied ? <CheckIcon /> : <CopyIcon />}
        {copied
          ? de
            ? "Kopiert"
            : "Copied"
          : retro
            ? de
              ? "Retro kopieren"
              : "Copy retro"
            : de
              ? "Prompt kopieren"
              : "Copy prompt"}
      </Button>
      {result?.value === prompt && !copied && (
        <textarea
          aria-label="Prompt"
          className="block w-full border p-2"
          autoFocus
          readOnly
          onFocus={(e) => e.currentTarget.select()}
          value={prompt}
        />
      )}
    </div>
  );
}

const repo = "https://github.com/OpenResilienceInitiative/ORISO-Helm";
export function SecurityPanel({ locale, register }: { locale: Locale; register: SecurityRegister }) {
  const [openOnly, setOpenOnly] = useState(true);
  const [search, setSearch] = useState("");
  const de = locale === "de";
  const t = (a: string, b: string) => (de ? a : b);
  const rows = register.state === "ready" ? register.rows : [];
  const count = rows.filter((r) => r.open).length;
  const visible = rows.filter(
    (r) =>
      (!openOnly || r.open) &&
      [r.id, r.package, r.image, r.advisory, "#" + r.ticket]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const context = (r: (typeof rows)[number]) =>
    [
      r.id,
      r.image,
      r.package,
      r.previous + " → " + r.current,
      r.advisory,
      r.open ? "open" : "absent in local scan",
      r.scanned,
      repo + "/issues/" + r.ticket,
    ].join(" · ");
  const instruction = t(
    "Prüfe Herstellerstand, laufenden Digest und Testergebnisse. Belege die Korrektur mit einem Funktionstest und erneutem Scan. Lass das Release ohne Nachweis leer.",
    "Check upstream status, running digest and tests. Verify the fix with a functional test and rescan. Leave release empty without evidence.",
  );
  return (
    <section
      className="grid min-w-0 gap-4 rounded-xl border bg-card p-5 shadow-sm"
      aria-label={t("Sicherheit", "Security")}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <ShieldCheckIcon />
            {t("Sicherheitsübersicht", "Security overview")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            ORISO · Trivy ·{" "}
            {t(
              "Lokaler Vergleich der Images. Staging ungeprüft.",
              "Local image comparison. Staging unverified.",
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {register.state === "ready" && register.release && (
            <a className="underline" href={repo + "/releases/tag/" + register.release}>
              Release {register.release}
            </a>
          )}
          <a className="underline" href={repo + "/security/dependabot"}>
            Dependabot
          </a>
          <a className="underline" href={repo + "/issues/751"}>
            {t("Sammelticket", "Parent")} #751
          </a>
          <CopyPrompt
            locale={locale}
            retro
            prompt={
              visible.length
                ? [
                    t(
                      "ORISO Retro · Untersuche Ursachen und wiederkehrende Fehler in den ausgewählten lokalen Befunden. Welche Abhängigkeitsupdates, CI-Regeln und E2E-Tests hätten sie verhindert? Ordne Maßnahmen, Nachweise und Verantwortliche zu.",
                      "ORISO retro · Review recurring causes in the selected local findings. Propose dependency updates, CI rules and E2E tests, evidence and owners.",
                    ),
                    instruction,
                    ...visible.map(context),
                  ].join("\n")
                : ""
            }
          />
        </div>
      </div>
      {register.state !== "ready" ? (
        <p role="status">
          {register.state === "disabled"
            ? t("Kein Prüfbericht verbunden.", "No report connected.")
            : t("Prüfbericht nicht lesbar.", "Report unavailable.")}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                aria-pressed={openOnly}
                variant={openOnly ? "default" : "outline"}
                onClick={() => setOpenOnly(true)}
              >
                {count} {t("offen", "open")}
              </Button>
              <Button
                size="sm"
                aria-pressed={!openOnly}
                variant={!openOnly ? "default" : "outline"}
                onClick={() => setOpenOnly(false)}
              >
                {t("Alle", "All")} {rows.length}
              </Button>
              <span className="text-sm text-muted-foreground">
                {rows.length - count} {t("lokal entfallen", "absent locally")} ·{" "}
                {new Set(rows.map((r) => r.advisory)).size} CVEs
              </span>
            </div>
            <Input
              aria-label={t("Befunde filtern", "Filter findings")}
              className="max-w-xs"
              placeholder={t("Image, Paket, Ticket oder CVE", "Image, package, issue or CVE")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="max-h-[34rem] divide-y overflow-auto">
            {!visible.length && (
              <p role="status" className="p-3">
                {t("Keine Treffer", "No results")}
              </p>
            )}
            {visible.map((r) => (
              <article
                key={r.id}
                className="grid items-center gap-3 py-3 text-sm lg:grid-cols-[1fr_1.7fr_1.2fr_auto]"
              >
                <div>
                  <a className="font-semibold underline" href={repo + "/issues/" + r.ticket}>
                    {r.id} · #{r.ticket}
                  </a>
                  <p className="capitalize text-muted-foreground">{r.image}</p>
                </div>
                <div className="break-all">
                  <strong>{r.package}</strong> · {r.advisory}
                  <p className="text-xs text-muted-foreground">
                    {r.previous === r.current ? r.current : r.previous + " → " + r.current}
                  </p>
                </div>
                <div>
                  <Badge className={r.open ? "bg-amber-100 text-amber-950" : ""} variant="secondary">
                    {r.open ? t("Offen", "Open") : t("Lokal entfallen", "Absent locally")}
                  </Badge>{" "}
                  <time className="text-xs text-muted-foreground">{r.scanned.slice(0, 10)}</time>
                </div>
                <CopyPrompt
                  locale={locale}
                  prompt={["ORISO · #751 · Trivy", context(r), instruction].join("\n")}
                />
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
