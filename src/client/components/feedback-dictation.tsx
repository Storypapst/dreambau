import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { Button } from "./ui/button";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((event: {
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export function useFeedbackDictation(
  de: boolean,
  disabled: boolean,
  append: (text: string) => void,
) {
  const current = useRef<Recognition | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "confirm" | "listening" | "stopping"
  >("idle");
  const [message, setMessage] = useState("");
  const active = phase === "listening" || phase === "stopping";
  const browser = window as SpeechWindow;
  const Recognizer =
    browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  const fallback = de
    ? "Bitte nutze die Diktierfunktion deiner Tastatur."
    : "Use your keyboard’s dictation feature.";
  useEffect(
    () => () => {
      const session = current.current;
      current.current = null;
      session?.abort();
    },
    [],
  );
  function finish(session: Recognition, info: string) {
    if (current.current !== session) return;
    current.current = null;
    setPhase("idle");
    setMessage(info);
  }
  // Some browser engines never send an end event after stop or permission loss.
  useEffect(() => {
    if (phase !== "stopping") return;
    const session = current.current;
    if (!session) return;
    const timer = window.setTimeout(() => {
      if (current.current !== session) return;
      finish(
        session,
        de
          ? "Zeitüberschreitung. Bitte prüfe den Text."
          : "Timed out. Please check the text.",
      );
      session.abort();
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [phase, de]);
  function start() {
    if (!Recognizer || current.current || disabled) return;
    let session: Recognition;
    try {
      session = new Recognizer();
    } catch {
      setPhase("idle");
      setMessage(fallback);
      return;
    }
    current.current = session;
    session.lang = de ? "de-DE" : "en-US";
    session.continuous = false;
    session.interimResults = false;
    let received = false;
    session.onresult = (event) => {
      if (current.current !== session || received) return;
      const words = Array.from(event.results)
        .filter((row) => row.isFinal)
        .map((row) => row[0].transcript.trim())
        .filter(Boolean)
        .join(" ");
      if (!words) return;
      received = true;
      append(words);
    };
    session.onend = () =>
      finish(
        session,
        received ? "" : de ? "Keine Sprache erkannt." : "No speech detected.",
      );
    session.onerror = (event) =>
      finish(
        session,
        event.error === "not-allowed"
          ? de
            ? "Mikrofon gesperrt. Bitte die Browserfreigabe prüfen."
            : "Microphone blocked. Check browser permissions."
          : fallback,
      );
    setPhase("listening");
    setMessage("");
    try {
      session.start();
    } catch {
      finish(session, fallback);
    }
  }
  function toggle() {
    const session = current.current;
    if (session) {
      setPhase("stopping");
      try {
        session.stop();
      } catch {
        finish(session, fallback);
        session.abort();
      }
      return;
    }
    setMessage("");
    if (!Recognizer) {
      setMessage(fallback);
      return;
    }
    setPhase(phase === "confirm" ? "idle" : "confirm");
  }
  const button = (
    <Button
      type="button"
      className="dictate"
      variant="ghost"
      size="sm"
      disabled={disabled || phase === "stopping"}
      aria-pressed={active}
      onClick={toggle}
    >
      {active ? <Square /> : <Mic />}
      {active ? (de ? "Stopp" : "Stop") : de ? "Diktieren" : "Dictate"}
    </Button>
  );
  const hint =
    phase === "confirm" ? (
      <div className="dictate-info">
        <p>
          {de
            ? "Der Browser kann Sprache an seinen Spracherkennungsdienst senden. Testmails speichert nur den Text."
            : "Your browser may send audio to its speech service. Testmails stores only text."}
        </p>
        <Button type="button" size="sm" onClick={start} disabled={disabled}>
          {de ? "Diktat starten" : "Start dictation"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setPhase("idle")}
        >
          {de ? "Abbrechen" : "Cancel"}
        </Button>
      </div>
    ) : active || message ? (
      <p className="dictate-info" role="status">
        {active
          ? phase === "stopping"
            ? de
              ? "Text wird erkannt …"
              : "Transcribing …"
            : de
              ? "Ich höre zu …"
              : "Listening …"
          : message}
      </p>
    ) : null;
  return { button, hint, active };
}
