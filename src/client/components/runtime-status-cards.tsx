import { CopyPrompt } from "./security-panel";
import { useEffect, useState } from "react";
import { ActivityIcon, ExternalLinkIcon, RefreshCwIcon } from "lucide-react";
import { loadRuntimeStatuses, type RuntimeState, type RuntimeStatusView } from "@/coordination-client";
import type { Locale } from "@/i18n";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

const stateLabels: Record<Locale, Record<RuntimeState, string>> = {
  de: { healthy: "Gesund", degraded: "Beeinträchtigt", offline: "Nicht erreichbar", unavailable: "Nicht geprüft" },
  en: { healthy: "Healthy", degraded: "Degraded", offline: "Unreachable", unavailable: "Not checked" }
};

export function RuntimeStatusCards({ locale, initialStatuses, project }: { locale: Locale; project?: RuntimeStatusView["project"]; initialStatuses?: RuntimeStatusView[] }) {
  const [statuses, setStatuses] = useState<RuntimeStatusView[] | null>(initialStatuses ?? null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    setFailed(false);
    try { setStatuses(await loadRuntimeStatuses()); }
    catch { setFailed(true); }
    finally { setRefreshing(false); }
  }

  useEffect(() => { if (!initialStatuses) void refresh(); }, [initialStatuses]);

  if (failed) return <Alert variant="destructive"><AlertTitle>{locale === "de" ? "Live-Status nicht erreichbar" : "Live status unavailable"}</AlertTitle><AlertDescription>{locale === "de" ? "Die Wissensansicht bleibt nutzbar. Bitte später erneut laden." : "The knowledge view remains available. Try again later."}</AlertDescription></Alert>;
  if (!statuses) return <div className="h-40 animate-pulse rounded-xl bg-muted" aria-label={locale === "de" ? "Live-Systeme werden geprüft" : "Checking live systems"} />;

  const scoped = statuses.filter(status => !project || project === status.project);
  if (!scoped.length) return <p className="text-muted-foreground">{locale === "de" ? "Keine Systemprüfungen eingerichtet." : "No system checks configured."}</p>;
  return <section className="flex flex-col gap-4" aria-labelledby="runtime-status-heading">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 id="runtime-status-heading" className="text-2xl font-semibold">{locale === "de" ? "Live-Systeme" : "Live systems"}</h2><p className="text-sm text-muted-foreground">{locale === "de" ? "Die Erreichbarkeit gilt aus Sicht des Prüfdienstes." : "Reachability as seen by the probe."}</p></div><Button variant="outline" onClick={refresh} disabled={refreshing}><RefreshCwIcon data-icon="inline-start" />{locale === "de" ? "Neu prüfen" : "Refresh"}</Button></div>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{scoped.map((status) => <Card key={status.id}>
      <CardHeader><CardTitle className="flex items-center gap-2"><ActivityIcon />{status.name}</CardTitle><CardDescription>{status.project.toUpperCase()} · {status.environment}</CardDescription><CardAction><StateBadge state={status.state} locale={locale} manifest={status.id === "understand-anything"} /></CardAction></CardHeader>
      <CardContent className="space-y-3"><p className="text-sm text-muted-foreground">{status.latencyMs === null ? (locale === "de" ? "Keine Antwortzeit verfügbar" : "No latency available") : `${status.latencyMs} ms`}</p>{status.publishedAt && <p className="text-sm text-muted-foreground">
        {locale === "de" ? "Veröffentlichter Stand" : "Published snapshot"}{" "}
        <time dateTime={status.publishedAt}>{new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(status.publishedAt))}</time>
      </p>}{status.metrics && <dl className="grid grid-cols-2 gap-2 text-sm">
        <Metric value={status.metrics.intakesBlocked} label={locale === "de" ? "blockiert" : "blocked"} />
        <Metric value={status.metrics.repairsQueued} label={locale === "de" ? "in Warteschlange" : "queued"} />
        <Metric value={status.metrics.repairsClaimed} label={locale === "de" ? "in Arbeit" : "in progress"} />
        <Metric value={status.metrics.repairsCompleted} label={locale === "de" ? "abgeschlossen" : "completed"} />
        <Metric value={status.metrics.retentionDays} label={locale === "de" ? "Tage Aufbewahrung" : "days retention"} />
        <Metric value={status.metrics.artifactsCount} label={locale === "de" ? "Artefakte" : "artifacts"} />
      </dl>}</CardContent>
      <CardFooter className="flex-wrap justify-between gap-2"><p className="text-xs text-muted-foreground">{new Date(status.checkedAt).toLocaleTimeString(locale === "de" ? "de-DE" : "en-GB")}</p>
        <CopyPrompt locale={locale} prompt={[
          [status.project.toUpperCase(),status.environment,status.name,status.state,status.checkedAt,status.url].filter(Boolean).join(" · "),
          status.metrics && JSON.stringify(status.metrics),
          locale === "de" ? "Prüfe Konfiguration, letzte Auslieferung, Zugriffsrechte und Erreichbarkeit aus Sicht des Prüfdienstes. Unterscheide fehlende Messwerte von einem Ausfall. Dokumentiere Ursache, E2E-Test und Nachweis. Keine Secrets." : "Check configuration, latest deployment, permissions and probe reachability. Distinguish missing data from downtime. Record cause, E2E test and evidence. No secrets."
        ].filter(Boolean).join("\n")}/>
        {status.url && <Button size="sm" variant="ghost" asChild><a href={status.url} target="_blank" rel="noreferrer"><ExternalLinkIcon data-icon="inline-start" />{locale === "de" ? "Öffnen" : "Open"}</a></Button>}</CardFooter>
    </Card>)}</div>
  </section>;
}

function Metric({ value, label }: { value: number; label: string }) {
  return <div className="rounded-md border bg-muted/30 px-2 py-1"><dt className="sr-only">{label}</dt><dd><strong>{value}</strong> {label}</dd></div>;
}

function StateBadge({ state, locale, manifest }: { state: RuntimeState; locale: Locale; manifest: boolean }) {
  const variant = state === "offline" ? "destructive" : state === "healthy" ? "secondary" : "outline";
  const label = manifest && state === "healthy"
    ? (locale === "de" ? "Manifest erreichbar" : "Manifest reachable")
    : stateLabels[locale][state];
  return <Badge variant={variant}>{label}</Badge>;
}
