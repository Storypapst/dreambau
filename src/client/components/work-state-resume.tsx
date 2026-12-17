import { readHandover } from "../../server/work-state/read-handover";
import { api } from "@/api";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { useEffect, useRef, useState } from "react";
import { CoordinationActions } from "./coordination-actions";
import { loadResumeContext } from "@/work-state-client";
import type { Locale } from "@/i18n";
// Only the most recent request across rows may write a continuation.
let activeCopy: AbortController | null = null;
export function WorkStateResume({
  id,
  subject = id,
  handover = false,
  disabled = false,
  locale,
  onPermissionDenied,
}: {
  id: string;
  subject?: string;
  handover?: boolean;
  disabled?: boolean;
  locale: Locale;
  onPermissionDenied: () => void;
}) {
  const [state, setState] = useState<"idle" | "copying" | "copied" | "error">("idle");
  const [manual, setManual] = useState("");
  const text = (de: string, en: string) => (locale === "de" ? de : en);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    setState("idle");
    setManual("");
    return () => {
      const current = pending.current;
      pending.current = null;
      current?.abort();
      if (current === activeCopy) activeCopy = null;
    };
  }, [id, disabled]);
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
      const context = handover
        ? await readHandover(
            (q) =>
              api("/work-state/items/" + encodeURIComponent(id) + "/handover" + q, {
                signal: controller.signal,
              }),
            locale,
          )
        : JSON.stringify(await loadResumeContext(id, controller.signal));
      if (controller.signal.aborted || pending.current !== controller) return;
      try {
        await navigator.clipboard.writeText(context);
      } catch (error) {
        if (!handover) throw error;
        if (!controller.signal.aborted && pending.current === controller) {
          setManual(context);
          setState("idle");
        }
        return;
      }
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
        busy={disabled || state === "copying"}
        copied={state === "copied"}
        copyLabel={
          handover ? text("Übergabe kopieren", "Copy handover") : text("Kontext kopieren", "Copy context")
        }
        onCopy={copy}
      />
      {manual && (
        <Dialog
          open
          onOpenChange={(set) => {
            if (!set) setManual("");
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{text("Übergabe", "Handover")}</DialogTitle>
            </DialogHeader>
            <textarea
              readOnly
              autoFocus
              aria-label="Markdown"
              className="h-72 rounded-md border p-2 text-sm"
              value={manual}
              onFocus={(e) => e.currentTarget.select()}
            />
          </DialogContent>
        </Dialog>
      )}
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
