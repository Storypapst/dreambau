import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";
import {
  CircleDot,
  Copy,
  MessageSquareText,
  Pencil,
  Undo2,
} from "lucide-react";
import { api } from "@/api";
import { loadWorkspaceRun, safeWorkspaceContentUrl } from "@/workspace-client";
import { exportFeedback, feedbackLink, exportImages } from "@/feedback-export";
import type {
  FeedbackMark,
  ScreenshotFeedback,
  WorkspaceRunDetail,
  WorkspaceFile,
  WorkspaceProject,
} from "../../shared/workspace.js";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { useFeedbackDictation } from "./feedback-dictation";
import "./evidence-feedback.css";

type Batch = { items: ScreenshotFeedback[]; next?: string | null };
async function load(
  project: WorkspaceProject,
  id?: string,
  file?: WorkspaceFile,
  runId?: string,
): Promise<Batch> {
  const params = new URLSearchParams({ project });
  if (id) params.set("id", id);
  if (file) {
    params.set("fileId", file.id);
    params.set("runId", file.runId);
  }
  if (runId) params.set("runId", runId);
  const items: ScreenshotFeedback[] = [];
  for (;;) {
    const page = await api<Batch>("/workspace/feedback?" + params.toString());
    items.push(...page.items);
    if (!page.next) return { items };
    params.set("before", page.next);
  }
}

export function FeedbackBasket({
  project,
  de,
}: {
  project: WorkspaceProject;
  de: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Batch>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [fallback, setFallback] = useState("");
  useEffect(() => {
    if (!open) return;
    let current = true;
    setData(undefined);
    setStatus("");
    setFallback("");
    load(project)
      .then((batch) => {
        if (current) {
          setData(batch);
          setChosen(batch.items.map((x) => x.id));
        }
      })
      .catch(() => {
        if (current)
          setStatus(
            de
              ? "Feedback konnte nicht geladen werden"
              : "Could not load feedback",
          );
      });
    return () => {
      current = false;
    };
  }, [open, project, de]);
  async function copy() {
    const value = exportFeedback(
      data!.items.filter((item) => chosen.includes(item.id)),
      location.origin,
    );
    try {
      await navigator.clipboard.writeText(value);
      setStatus(de ? "Kopiert" : "Copied");
    } catch {
      setFallback(value);
      setStatus(de ? "Bitte manuell kopieren" : "Copy manually");
    }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <MessageSquareText />
        Feedback
      </Button>
      <DialogContent className="feedback-basket">
        <DialogHeader>
          <DialogTitle>{project.toUpperCase()} · Feedback</DialogTitle>
          <DialogDescription>
            {de
              ? "Eigene Kommentare aus mehreren Läufen mit Bildlinks und Arbeitsauftrag für die KI kopieren."
              : "Copy your comments across runs with screenshot links and AI instructions."}
          </DialogDescription>
        </DialogHeader>
        {!data && !status && <p>…</p>}
        {data && (
          <>
            {!data.items.length ? (
              <p>{de ? "Noch keine Kommentare" : "No comments yet"}</p>
            ) : (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setChosen(chosen.length ? [] : data.items.map((x) => x.id));
                    setFallback("");
                    setStatus("");
                  }}
                >
                  {chosen.length
                    ? de
                      ? "Auswahl aufheben"
                      : "Deselect all"
                    : de
                      ? "Alle auswählen"
                      : "Select all"}
                </Button>
                <div className="feedback-list">
                  {data.items.map((item) => (
                    <div key={item.id}>
                      <input
                        type="checkbox"
                        aria-label={item.filename}
                        checked={chosen.includes(item.id)}
                        onChange={(event) => {
                          setChosen(
                            event.target.checked
                              ? [...chosen, item.id]
                              : chosen.filter((id) => id !== item.id),
                          );
                          setStatus("");
                          setFallback("");
                        }}
                      />
                      <div>
                        <a href={feedbackLink(item, location.origin)}>
                          {item.title} · {item.filename}
                        </a>
                        <p>{item.text}</p>
                        <small>
                          {item.repository} · {item.marks.length}{" "}
                          {de ? "Markierungen" : "marks"}
                        </small>
                      </div>
                    </div>
                  ))}
                </div>
                <Button disabled={!chosen.length} onClick={copy}>
                  <Copy />
                  {chosen.length} {de ? "für KI kopieren" : "copy for AI"}
                </Button>
              </>
            )}
          </>
        )}
        <span role="status">{status}</span>
        {fallback && (
          <textarea
            readOnly
            value={fallback}
            onFocus={(e) => e.target.select()}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function FeedbackImage({
  file,
  src,
  de,
  project,
  onError,
  closeGuard,
}: {
  file: WorkspaceFile;
  src: string;
  de: boolean;
  project: WorkspaceProject;
  onError: () => void;
  closeGuard: RefObject<null | (() => Promise<boolean>)>;
}) {
  const [marks, setMarks] = useState<FeedbackMark[]>([]);
  const [view, setView] = useState<FeedbackMark[]>([]);
  const [tool, setTool] = useState<FeedbackMark["tool"] | null>(null);
  const [text, setText] = useState("");
  const [notes, setNotes] = useState<ScreenshotFeedback[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [size, setSize] = useState([1, 1]);
  const drawing = useRef<number | null>(null);
  const saving = useRef(false);
  const submission = useRef<{ body: string; id: string } | null>(null);
  const [manual, setManual] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [overflow, setOverflow] = useState("");
  const appendWords = (words: string) =>
    text + (text && !/\s$/.test(text) ? " " : "") + words;
  const insertion = appendWords(overflow);
  const voice = useFeedbackDictation(de, busy || !!overflow, (words) => {
    const value = appendWords(words);
    if (value.length > 4000) {
      setOverflow(words);
      return;
    }
    setText(value);
    setNotice("");
    inputRef.current?.focus();
  });
  const locked = busy || voice.active || !!overflow;
  async function copyImage() {
    if (!(await save())) return;
    setBusy(true);
    setManual("");
    setError("");
    try {
      const [run, batch, shared] = await Promise.all([
        loadWorkspaceRun("evidence-run", file.runId),
        load(project, undefined, file),
        selected
          ? load(project, selected, file)
          : Promise.resolve({ items: [] }),
      ]);
      if (
        (selected &&
          !shared.items.some(
            (item) => item.id === selected && item.sha256 === file.sha256,
          )) ||
        run.project !== project ||
        !run.files.some(
          (f) =>
            imageKey(f) === imageKey(file) &&
            f.sha256 === file.sha256 &&
            f.previewUrl,
        )
      )
        throw Error();
      const comments = new Map(
        [...shared.items, ...batch.items].map((n) => [n.id, n]),
      );
      const value = exportImages(
        run,
        [file],
        [...comments.values()],
        location.origin,
      );
      try {
        await navigator.clipboard.writeText(value);
        setNotice(de ? "Kopiert" : "Copied");
      } catch {
        setManual(value);
        setNotice(de ? "Bitte manuell kopieren" : "Copy manually");
      }
    } catch {
      setError(de ? "Bildlink nicht verfügbar" : "Image link unavailable");
    } finally {
      setBusy(false);
    }
  }
  const selected = new URLSearchParams(location.search).get("feedback");
  useEffect(() => {
    let active = true;
    load(project, selected ?? undefined, file)
      .then((batch) => {
        if (!active) return;
        const matching = batch.items.filter(
          (item) =>
            item.runId === file.runId &&
            item.fileId === file.id &&
            item.sha256 === file.sha256,
        );
        setNotes((prev) => (prev.length ? prev : matching));
        setView((prev) => (prev.length ? prev : (matching[0]?.marks ?? [])));
        if (selected && !matching.length)
          setError(
            de ? "Markierung nicht verfügbar" : "Annotation unavailable",
          );
      })
      .catch(() => {
        if (active)
          setError(de ? "Kommentare nicht verfügbar" : "Comments unavailable");
      });
    return () => {
      active = false;
    };
  }, [file.id, file.runId, project, selected, file.sha256, de]);
  async function save() {
    if (saving.current || locked) return false;
    if (!text.trim() && !marks.length) {
      setTool(null);
      return true;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const input = {
        runId: file.runId,
        fileId: file.id,
        sha256: file.sha256,
        text,
        marks,
      };
      if (new Blob([JSON.stringify(input)]).size > 63000) {
        setError(
          de
            ? "Zeichnung zu groß. Bitte den letzten Strich zurücknehmen."
            : "Drawing too large. Undo the last stroke.",
        );
        return false;
      }
      const body = JSON.stringify(input);
      if (submission.current?.body !== body)
        submission.current = { body, id: crypto.randomUUID() };
      const { id } = await api<{ id: string }>("/workspace/feedback", {
        method: "POST",
        body: JSON.stringify({ ...input, requestId: submission.current.id }),
      });
      submission.current = null;
      setView(marks);
      setMarks([]);
      setText("");
      setTool(null);
      setNotice(de ? "Gespeichert" : "Saved");
      try {
        const result = await load(project, id);
        setNotes((prev) => [...result.items, ...prev]);
      } catch {
        setError(
          de ? "Gespeichert. Ansicht neu laden." : "Saved. Reload the viewer.",
        );
      }
      return true;
    } catch {
      setError(
        de
          ? "Speichern fehlgeschlagen. Eingabe bleibt erhalten."
          : "Save failed. Your draft is still here.",
      );
      return false;
    } finally {
      setBusy(false);
      saving.current = false;
    }
  }
  useEffect(() => {
    closeGuard.current = save;
    return () => {
      closeGuard.current = null;
    };
  });
  const point = (e: PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const unit = (n: number) =>
      Math.round(Math.max(0, Math.min(1, n)) * 10000) / 10000;
    return [
      unit((e.clientX - r.left) / r.width),
      unit((e.clientY - r.top) / r.height),
    ];
  };
  function start(e: PointerEvent<SVGSVGElement>) {
    if (marks.length >= 100) {
      setError(
        de
          ? "Bitte zuerst die 100 Markierungen speichern."
          : "Save the current 100 marks first.",
      );
      return;
    }
    if (!tool || busy || !e.isPrimary || e.button !== 0) return;
    const xy = point(e);
    setNotice("");
    if (tool === "pen") {
      drawing.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setMarks((prev) => [...prev, { tool, points: [xy] }]);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (drawing.current !== e.pointerId || busy || tool !== "pen") return;
    const xy = point(e);
    setMarks((prev) => {
      const last = prev.at(-1);
      if (!last || last.tool !== "pen" || last.points.length >= 2000)
        return prev;
      return [...prev.slice(0, -1), { ...last, points: [...last.points, xy] }];
    });
  }
  const shown = tool || marks.length ? marks : view;
  let pin = 0;
  return (
    <section className="shot-feedback">
      <div className="shot-tools">
        {(["pin", "pen"] as const).map((mode) => (
          <Button
            key={mode}
            size="sm"
            variant={tool === mode ? "default" : "outline"}
            aria-pressed={tool === mode}
            disabled={busy}
            onClick={() => {
              setTool(mode);
              setNotice("");
            }}
          >
            {mode === "pin" ? (
              <>
                <CircleDot />
                {de ? "Nummer" : "Number"}
              </>
            ) : (
              <>
                <Pencil />
                {de ? "Stift" : "Pen"}
              </>
            )}
          </Button>
        ))}
        {tool && (
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy || !marks.length}
              onClick={() => setMarks((m) => m.slice(0, -1))}
            >
              <Undo2 />
              {de ? "Zurück" : "Undo"}
            </Button>
            <Button size="sm" disabled={locked} onClick={() => void save()}>
              {de ? "Fertig" : "Done"}
            </Button>
          </>
        )}
      </div>
      <div className="shot-frame">
        <div>
          <img
            src={src}
            alt={file.caption || file.filename}
            onError={onError}
            draggable={false}
            onLoad={(e) =>
              setSize([
                e.currentTarget.naturalWidth,
                e.currentTarget.naturalHeight,
              ])
            }
          />
          <svg
            className={tool ? "drawing" : ""}
            aria-label={de ? "Bildmarkierungen" : "Image annotations"}
            onPointerDown={start}
            onPointerMove={move}
            onLostPointerCapture={() => (drawing.current = null)}
            onPointerCancel={() => (drawing.current = null)}
            onPointerUp={() => (drawing.current = null)}
          >
            {shown.map((m, i) => {
              const [x, y] = m.points[0];
              return m.tool === "pin" ? (
                <g key={i}>
                  <circle
                    cx={x * 100 + "%"}
                    cy={y * 100 + "%"}
                    r="13"
                    stroke="white"
                    strokeWidth="2"
                    fill="#be123c"
                  />
                  <text
                    x={x * 100 + "%"}
                    y={y * 100 + "%"}
                    dy=".35em"
                    textAnchor="middle"
                    fill="white"
                    fontSize="12"
                    fontWeight="bold"
                  >
                    {++pin}
                  </text>
                </g>
              ) : (
                <svg
                  key={i}
                  viewBox={`0 0 ${size[0]} ${size[1]}`}
                  preserveAspectRatio="none"
                >
                  <polyline
                    fill="none"
                    stroke="#e11d48"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    points={[m.points[0], ...m.points]
                      .map(([a, b]) => [a * size[0], b * size[1]].join(","))
                      .join(" ")}
                  />
                </svg>
              );
            })}
          </svg>
        </div>
      </div>
      <div className="shot-composer">
        <div className="shot-heading">
          <label htmlFor="evidence-comment">
            <MessageSquareText size={17} />
            {de ? "Kommentar" : "Comment"}
          </label>
          {voice.button}
        </div>
        {voice.hint}
        <textarea
          id="evidence-comment"
          ref={inputRef}
          rows={4}
          readOnly={voice.active}
          disabled={busy}
          placeholder={
            de
              ? "Was fällt dir auf? Beschreibe hier, was sich ändern soll."
              : "What did you notice? Describe what should change."
          }
          value={text}
          maxLength={4000}
          onChange={(e) => {
            setText(e.target.value);
            setNotice("");
          }}
        />
        {overflow && (
          <div className="dictate-info" role="alert">
            <p>
              {de
                ? "Nicht genug Platz. Kürze deinen Kommentar und füge das Diktat ein."
                : "Shorten your comment to insert the dictation."}
            </p>
            <p>{overflow}</p>
            <Button
              size="sm"
              disabled={insertion.length > 4000}
              onClick={() => {
                setText(insertion);
                setOverflow("");
              }}
            >
              {de ? "Einfügen" : "Insert"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOverflow("")}>
              {de ? "Verwerfen" : "Discard"}
            </Button>
          </div>
        )}
        <div className="shot-footer">
          <small>{text.length} / 4000</small>
          <Button
            size="sm"
            disabled={locked || (!text.trim() && !marks.length)}
            onClick={() => void save()}
          >
            {de ? "Speichern" : "Save"}
          </Button>
        </div>
      </div>
      <Button className="shot-copy" disabled={locked} onClick={copyImage}>
        <Copy />
        {de ? "Bild und Kommentar kopieren" : "Copy image and comment"}
      </Button>
      <small role="status" className="shot-status">
        {notice ||
          (de
            ? "Für KI · Bildlink, Kommentar und Laufdaten"
            : "For AI · Image link, comment and run details")}
      </small>
      {manual && (
        <textarea readOnly value={manual} onFocus={(e) => e.target.select()} />
      )}
      {error && <p role="alert">{error}</p>}
      {notes.map((note) => (
        <button
          type="button"
          className="shot-note"
          key={note.id}
          disabled={!!tool}
          onClick={() => setView(note.marks)}
        >
          <strong>
            {note.marks.length === 0
              ? de
                ? "Kommentar"
                : "Comment"
              : note.marks.length === 1
                ? de
                  ? "1 Markierung"
                  : "1 mark"
                : note.marks.length + " " + (de ? "Markierungen" : "marks")}
          </strong>{" "}
          {note.text}
        </button>
      ))}
    </section>
  );
}

const imageKey = (file: WorkspaceFile) => JSON.stringify([file.runId, file.id]);
export function RunImages({
  run,
  de,
}: {
  run: WorkspaceRunDetail;
  de: boolean;
}) {
  const images = run.files.filter(
    (file) =>
      file.contentType.startsWith("image/") &&
      safeWorkspaceContentUrl(file, "preview"),
  );
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [manual, setManual] = useState("");
  useEffect(() => {
    if (!open) return;
    setSelected(images.map(imageKey));
    setStatus("");
    setManual("");
  }, [open, run, de]);
  if (!images.length) return null;
  function choose(keys: string[]) {
    setSelected(keys);
    setStatus("");
    setManual("");
  }
  async function copy() {
    setBusy(true);
    setStatus("");
    setManual("");
    try {
      const picked = images.filter((file) => selected.includes(imageKey(file)));
      const notes: ScreenshotFeedback[] = [];
      const owners: WorkspaceRunDetail[] = [];
      for (const id of new Set(picked.map((f) => f.runId))) {
        const owner =
          run.source === "evidence-run" && run.id === id
            ? run
            : await loadWorkspaceRun("evidence-run", id);
        if (
          owner.project !== run.project ||
          owner.environment !== run.environment
        )
          throw Error();
        owners.push(owner);
        notes.push(
          ...(await load(run.project, undefined, undefined, id)).items,
        );
      }
      const value = exportImages(run, picked, notes, location.origin, owners);
      try {
        await navigator.clipboard.writeText(value);
        setStatus(de ? "Kopiert" : "Copied");
      } catch {
        setManual(value);
        setStatus(de ? "Bitte manuell kopieren" : "Copy manually");
      }
    } catch {
      setStatus(
        de
          ? "Feedback nicht verfügbar. Auswahl prüfen."
          : "Feedback unavailable. Check your selection.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Copy />
        {de ? "Bilder kopieren" : "Copy images"}
      </Button>
      <DialogContent className="feedback-basket">
        <DialogHeader>
          <DialogTitle>
            {de ? "Bilder aus diesem Lauf" : "Images from this run"}
          </DialogTitle>
          <DialogDescription>
            {de
              ? "Ein Text mit geschützten Bildlinks, Feedback und Laufdaten. Keine Bildanhänge."
              : "One text with private image links, feedback and run details. No attachments."}
          </DialogDescription>
        </DialogHeader>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => choose(selected.length ? [] : images.map(imageKey))}
        >
          {selected.length
            ? de
              ? "Auswahl aufheben"
              : "Deselect all"
            : de
              ? "Alle auswählen"
              : "Select all"}
        </Button>
        <div className="feedback-list">
          {images.map((file) => {
            const key = imageKey(file);
            return (
              <label key={key}>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={selected.includes(key)}
                  onChange={(event) =>
                    choose(
                      event.target.checked
                        ? [...selected, key]
                        : selected.filter((k) => k !== key),
                    )
                  }
                />
                <img
                  alt=""
                  loading="lazy"
                  src={safeWorkspaceContentUrl(file, "preview")!}
                />
                <span>
                  {file.caption || file.filename}
                  <br />
                  <small>{file.filename}</small>
                </span>
              </label>
            );
          })}
        </div>
        <Button disabled={!selected.length || busy} onClick={copy}>
          <Copy />
          {selected.length}{" "}
          {de
            ? selected.length === 1
              ? "Bild für KI kopieren"
              : "Bilder für KI kopieren"
            : "images for AI"}
        </Button>
        <span role="status">{status}</span>
        {manual && (
          <textarea
            value={manual}
            readOnly
            onFocus={(e) => e.target.select()}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
