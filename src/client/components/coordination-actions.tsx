import { useEffect, useState } from "react";
import { CheckIcon, CopyIcon, ExternalLinkIcon, MoreHorizontalIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import type { Locale } from "@/i18n";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";

type Action = { label: string } & ({ href: string } | { select: () => void });
type MenuProps = {
  locale: Locale;
  subject: string;
  actions?: Action[];
};

const itemStyle =
  "flex min-h-9 cursor-pointer items-center gap-2 rounded-sm px-3 text-sm outline-none data-[highlighted]:bg-accent data-[disabled]:opacity-50";

export function CoordinationActions({
  locale,
  subject,
  actions = [],
  copyLabel,
  onCopy,
  copied,
  busy,
}: MenuProps & {
  copyLabel: string;
  onCopy?: () => void;
  copied?: boolean;
  busy?: boolean;
}) {
  const de = locale === "de";
  const label = (de ? "Mehr" : "More") + " · " + subject;
  if (!actions.length && !onCopy) return null;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button type="button" size="icon" variant="ghost" aria-label={label} title={label} disabled={busy}>
          {copied ? <CheckIcon aria-hidden /> : <MoreHorizontalIcon aria-hidden />}
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          collisionPadding={10}
          aria-label={label}
          className="z-50 min-w-44 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {actions.map((action) =>
            "href" in action ? (
              <DropdownMenu.Item key={action.label} className={itemStyle} asChild>
                <a href={action.href} target="_blank" rel="noreferrer">
                  <ExternalLinkIcon className="size-4" />
                  {action.label}
                </a>
              </DropdownMenu.Item>
            ) : (
              <DropdownMenu.Item key={action.label} className={itemStyle} onSelect={action.select}>
                {action.label}
              </DropdownMenu.Item>
            ),
          )}
          {onCopy && (
            <DropdownMenu.Item className={itemStyle} onSelect={onCopy}>
              <CopyIcon className="size-4" />
              {copyLabel}
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function PromptActions({ prompt, retro, ...menu }: MenuProps & { prompt: string; retro?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const de = menu.locale === "de";
  const label = retro ? (de ? "Retro kopieren" : "Copy retro") : de ? "Prompt kopieren" : "Copy prompt";
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
    } catch {
      setManual(true);
    }
  }
  return (
    <>
      <CoordinationActions {...menu} copyLabel={label} onCopy={prompt ? copy : undefined} copied={copied} />
      {copied && (
        <span role="status" className="sr-only">
          {de ? "Kopiert" : "Copied"}
        </span>
      )}
      {manual && (
        <Dialog open onOpenChange={setManual}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{label}</DialogTitle>
            </DialogHeader>
            <textarea
              readOnly
              autoFocus
              aria-label="Prompt"
              className="h-48 w-full rounded-md border p-2 text-sm"
              value={prompt}
              onFocus={(e) => e.currentTarget.select()}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
