import { useEffect, useRef, useState } from "react";
import { CoordinationActions } from "./coordination-actions";
import { loadResumeContext } from "@/work-state-client";
import type { Locale } from "@/i18n";
// Only the most recent request across rows may write a continuation.
let activeCopy: AbortController | null = null;
export function WorkStateResume({
  id,
  subject = id,
  locale,
  onPermissionDenied,
}: {
  id: string;
  subject?: string;
  locale: Locale;
  onPermissionDenied: () => void;
}) {
  const [state, setState] = useState<"idle" | "copying" | "copied" | "error">("idle");
  const text = (de: string, en: string) => (locale === "de" ? de : en);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    setState("idle");
    return () => {
      const current = pending.current;
      pending.current = null;
      current?.abort();
      if (current === activeCopy) activeCopy = null;
    };
  }, [id]);
  useEffect(() => {
    if (state !== "copied") return;
    const timer = window.setTimeout(() => setState("idle"), 1800);
    return () => window.clearTimeout(timer);
  }, [state]);
  async function copy() {
    activeCopy?.abort();
    const controller = new AbortController();
    activeCopy = pending.current = controller;
    controller.signal.addEventListener(
      "abort",
      () => {
        if (pending.current === controller) setState("idle");
      },
      { once: true },
    );
    setState("copying");
    try {
      const context = await loadResumeContext(id, controller.signal);
      if (controller.signal.aborted || pending.current !== controller) return;
      await navigator.clipboard.writeText(JSON.stringify(context));
      if (!controller.signal.aborted && pending.current === controller) setState("copied");
    } catch (error) {
      if (controller.signal.aborted || pending.current !== controller) return;
      if (
        error instanceof Error &&
        [
          "scope_denied",
          "unauthorized",
          "session_required",
          "strong_auth_required",
          "HTTP 401",
          "HTTP 403",
        ].includes(error.message)
      )
        onPermissionDenied();
      else setState("error");
    }
  }
  return (
    <div>
      <CoordinationActions
        locale={locale}
        subject={subject}
        busy={state === "copying"}
        copied={state === "copied"}
        copyLabel={text("Kontext kopieren", "Copy context")}
        onCopy={copy}
      />
      {state === "copied" && (
        <span className="sr-only" role="status">
          {text("Kopiert", "Copied")}
        </span>
      )}
      {state === "error" && (
        <p className="text-xs text-destructive" role="alert">
          {text("Kopieren fehlgeschlagen", "Could not copy")}
        </p>
      )}
    </div>
  );
}
