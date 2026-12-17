import { PromptActions } from "./coordination-actions";
import { useEffect, useState } from "react";
import { ActivityIcon, RefreshCwIcon } from "lucide-react";
import { loadRuntimeStatuses, type RuntimeState, type RuntimeStatusView } from "@/coordination-client";
import type { Locale } from "@/i18n";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const stateLabels: Record<Locale, Record<RuntimeState, string>> = {
  de: {
    healthy: "Gesund",
    degraded: "Beeinträchtigt",
    offline: "Nicht erreichbar",
    unavailable: "Nicht verifiziert",
  },
  en: { healthy: "Healthy", degraded: "Degraded", offline: "Unreachable", unavailable: "Unverified" },
};

export function RuntimeStatusCards({
  locale,
  initialStatuses,
  project,
}: {
  locale: Locale;
  project?: RuntimeStatusView["project"];
  initialStatuses?: RuntimeStatusView[];
}) {
  const [statuses, setStatuses] = useState<RuntimeStatusView[] | null>(initialStatuses ?? null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    setFailed(false);
    try {
      setStatuses(await loadRuntimeStatuses());
    } catch {
      setFailed(true);
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (!initialStatuses) void refresh();
  }, [initialStatuses]);

  if (failed)
    return (
      <Alert variant="destructive">
        <AlertTitle>
          {locale === "de" ? "Live-Status nicht erreichbar" : "Live status unavailable"}
        </AlertTitle>
        <AlertDescription>
          {locale === "de"
            ? "Die Wissensansicht bleibt nutzbar. Bitte später erneut laden."
            : "The knowledge view remains available. Try again later."}
        </AlertDescription>
      </Alert>
    );
  if (!statuses)
    return (
      <div
        className="h-40 animate-pulse rounded-xl bg-muted"
        aria-label={locale === "de" ? "Live-Systeme werden geprüft" : "Checking live systems"}
      />
    );

  const scoped = statuses.filter((status) => !project || project === status.project);
  if (!scoped.length)
    return (
      <p className="text-muted-foreground">
        {locale === "de" ? "Keine Systemprüfungen eingerichtet." : "No system checks configured."}
      </p>
    );
  return (
    <section className="flex flex-col gap-4" aria-labelledby="runtime-status-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="runtime-status-heading" className="text-2xl font-semibold">
            {locale === "de" ? "Live-Systeme" : "Live systems"}
          </h2>
        </div>
        <Button variant="outline" onClick={refresh} disabled={refreshing}>
          <RefreshCwIcon data-icon="inline-start" />
          {locale === "de" ? "Neu prüfen" : "Refresh"}
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {scoped.map((status) => (
          <Card key={status.id} className="gap-3 py-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 self-center [overflow-wrap:anywhere]">
                <ActivityIcon />
                {status.name}
              </CardTitle>
              <CardDescription className="col-span-2">
                {status.project.toUpperCase()} · {status.environment} ·{" "}
                {new Date(status.checkedAt).toLocaleTimeString(locale === "de" ? "de-DE" : "en-GB")}
                {status.latencyMs !== null && " · " + status.latencyMs + "\u00a0ms"}
              </CardDescription>
              <CardAction className="row-span-1 flex items-center gap-1">
                <StateBadge
                  state={status.state}
                  locale={locale}
                  manifest={status.id === "understand-anything"}
                />{" "}
                <PromptActions
                  locale={locale}
                  subject={status.name}
                  actions={
                    status.url ? [{ label: locale === "de" ? "Öffnen" : "Open", href: status.url }] : []
                  }
                  prompt={[
                    [
                      status.project.toUpperCase(),
                      status.environment,
                      status.name,
                      status.state,
                      status.checkedAt,
                      status.url,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                    status.metrics && JSON.stringify(status.metrics),
                    locale === "de"
                      ? "Prüfe Konfiguration, letzte Auslieferung, Zugriffsrechte und Erreichbarkeit aus Sicht des Prüfdienstes. Unterscheide fehlende Messwerte von einem Ausfall. Dokumentiere Ursache, E2E-Test und Nachweis. Keine Secrets."
                      : "Check configuration, latest deployment, permissions and probe reachability. Distinguish missing data from downtime. Record cause, E2E test and evidence. No secrets.",
                  ]
                    .filter(Boolean)
                    .join("\n")}
                />
              </CardAction>
            </CardHeader>
            {(status.publishedAt || status.metrics) && (
              <CardContent className="space-y-3">
                {status.publishedAt && (
                  <p className="text-sm text-muted-foreground">
                    {locale === "de" ? "Veröffentlichter Stand" : "Published snapshot"}{" "}
                    <time dateTime={status.publishedAt}>
                      {new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", {
                        dateStyle: "medium",
                        timeZone: "UTC",
                      }).format(new Date(status.publishedAt))}
                    </time>
                  </p>
                )}
                {status.metrics && (
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <Metric
                      value={status.metrics.intakesBlocked}
                      label={locale === "de" ? "blockiert" : "blocked"}
                    />
                    <Metric
                      value={status.metrics.repairsQueued}
                      label={locale === "de" ? "in Warteschlange" : "queued"}
                    />
                    <Metric
                      value={status.metrics.repairsClaimed}
                      label={locale === "de" ? "in Arbeit" : "in progress"}
                    />
                    <Metric
                      value={status.metrics.repairsCompleted}
                      label={locale === "de" ? "abgeschlossen" : "completed"}
                    />
                    <Metric
                      value={status.metrics.retentionDays}
                      label={locale === "de" ? "Tage Aufbewahrung" : "days retention"}
                    />
                    <Metric
                      value={status.metrics.artifactsCount}
                      label={locale === "de" ? "Artefakte" : "artifacts"}
                    />
                  </dl>
                )}
              </CardContent>
            )}
          </Card>
        ))}
      </div>
    </section>
  );
}

function Metric({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-md border bg-muted/30 px-2 py-1">
      <dt className="sr-only">{label}</dt>
      <dd>
        <strong>{value}</strong> {label}
      </dd>
    </div>
  );
}

function StateBadge({ state, locale, manifest }: { state: RuntimeState; locale: Locale; manifest: boolean }) {
  const variant = state === "offline" ? "destructive" : state === "healthy" ? "secondary" : "outline";
  const label =
    manifest && state === "healthy"
      ? locale === "de"
        ? "Manifest erreichbar"
        : "Manifest reachable"
      : stateLabels[locale][state];
  return <Badge variant={variant}>{label}</Badge>;
}
