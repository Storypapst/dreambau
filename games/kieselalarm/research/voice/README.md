# Kieselalarm: Welche Stimme versteht ein Kind?

**Hörseite (iPhone):** https://claude.ai/artifact/CvNkjzoGFt61SvjvEaeeJ4 (privat, Frank)
Dieser Ordner ist Recherche. Er wird nicht gemergt und ändert keinen Spielcode.

## Das Problem

Kinder und Tester sagen immer wieder: „Ich verstehe das Wort nicht.“ In einem
Rechtschreibspiel ist das schlimm. Wer „Bibliothek“ falsch hört, schreibt es falsch,
und die Lernstatistik zählt einen Rechtschreibfehler, der in Wahrheit ein Hörfehler war.
Frank möchte außerdem: Tippt das Kind noch einmal auf das Wort, kommt es **langsam und deutlich**.

## Was wir gemacht haben

Zehn schwere Wörter (Bibliothek, Spur, verraten, Hand, Wiese, Katze, Straße, Mäuse,
fahren, Fahrrad) haben wir in fünf Stimmen erzeugt, dazu mehrere Langsam-Varianten.
Jede Probe hat eine automatische Spracherkennung (Whisper) gehört. Bei vier Wörtern mit
s, sch oder ß haben wir zusätzlich gemessen, wie hell die Zischlaute klingen.

## Ergebnis

| Variante | Erkannt | Zischlaute | Lizenz für Kinder-App |
|---|---|---|---|
| Thorsten medium (heute) | 9/10 | dumpf (−23,7 dB) | frei (CC0) |
| **Thorsten high (Piper, lokal)** | 9/10 („fahren“ → „Fahnen“) | heller (≈ −20 dB) | frei (CC0) |
| ElevenLabs v2 „Sarah“ | 9/10 („Wiese“ → „Visa“) | am hellsten (−10,2 dB) | **nur mit schriftlicher Freigabe von ElevenLabs** |
| ElevenLabs v3 „Laura“ | 6/10 | mittel | wie oben, dazu unruhig |
| MiniMax 2.6 HD | 9/10 („Spur“ wurde buchstabiert) | mittel | Bedingungen nicht geprüft |

**Langsam:**

| Weg | Erkannt | Bewertung |
|---|---|---|
| Fertige Aufnahme dehnen (heute) | 10/10 | Das Dumpfe bleibt. Dehnen kann kurze Laute wie das t in „Hand“ verwischen. |
| Stimme spricht selbst langsam (Sarah Tempo 0,7) | 10/10 | klingt natürlich, bester Wert |
| Stimme spricht selbst langsam (Thorsten `length_scale` 1,6) | 9/10 („Mäuse“ → „Neuse“) | natürlich, kostenlos |
| Silben mit Pausen („Bi … bli … o … thek“) | wird nicht als Wort erkannt | gut als Tipp, nicht als Vorlesen |

**Satz davor** („Die Hand. Hand.“): Das Wort wird verständlich, aber das Kind hört zwei Wörter
mehr. Ein Satz nur als unsichtbarer Kontext (ElevenLabs `previous_text`) hat bei „Hand“
geschadet (erkannt als „Hunt“). Unsere Empfehlung: Satz nur bei gleich klingenden Wörtern
(„Weg“/„weg“), so wie heute schon.

## Empfehlung

1. **Normal:** Auf **Thorsten high** wechseln. Gleiche Stimme, hellere Zischlaute, kostenlos und frei nutzbar.
   ElevenLabs „Sarah“ klingt am klarsten, darf aber in einer Kinder-App nur mit schriftlicher Freigabe von ElevenLabs
   eingesetzt werden. Wer Sarah will, fragt zuerst dort an.
2. **Langsam:** Die Stimme erzeugt das Wort langsam neu (zweiter Clip pro Wort). Die fertige Aufnahme wird nicht mehr gedehnt.
3. **Bedienung:** Tippen auf das Wort spielt es normal. Ein zweites Tippen innerhalb von 4 Sekunden
   spielt den langsamen Clip. Der Langsam-Knopf bleibt für Kinder, die das Doppeltippen nicht kennen.
   Silben gibt es nur im Tipp.

**Beispiel mit diesem Ansatz:** Ein Kind hört „Spur“, versteht es nicht und tippt zweimal.
Es hört ein natürlich langsames „Spuuur“ mit deutlichem sch. Es schreibt das Wort, und die
Statistik misst Rechtschreibung.
**Beispiel ohne:** Das Kind hört das dumpfe „Spur“, tippt auf „Langsam“ und bekommt dieselbe
dumpfe Aufnahme, nur gedehnt. Es rät „Schur“, und die Statistik meldet einen sp-Fehler, den
das Kind gar nicht gemacht hat.

## Offline auf iPhone und iPad (nur als Notlösung)

Apple bietet deutsche Systemstimmen (Anna, Helena, Martin, Markus, Petra, Yannick) über `AVSpeechSynthesizer`.
Die guten Versionen („erweitert“ und „premium“) muss die Familie selbst in den Einstellungen laden. Sie sind teils über
100 MB groß. Die App kann nur prüfen, ob sie da sind, sie kann den Download nicht auslösen.
Deshalb: eigene Clips mitliefern und die Systemstimme nur nehmen, wenn ein Clip fehlt.

## Was geprüft ist und was nicht

- **Geprüft:** Preise auf den fal-Modellseiten (0,10 $ pro 1.000 Zeichen für ElevenLabs v2, v3 und MiniMax 2.6 HD).
  Die ElevenLabs-Nutzungsrichtlinie (Stand 9. Okt. 2026) haben wir selbst nachgelesen: „Apps, products, or experiences
  directed at individuals under 18 are prohibited unless we have assessed and approved them in writing.“
  Sie gilt auch für Nutzung „through an authorized reseller“. Thorsten-Datensatz: CC0 (Piper-Modellkarte).
- **Nicht geprüft:** ob fal als „authorized reseller“ gilt. Ob fal-Ausgaben einem bezahlten ElevenLabs-Tarif mit
  kommerzieller Nutzung entsprechen. Die Bedingungen von MiniMax. Ob fal pro Anfrage eine Mindestgebühr berechnet.
  Ob echte Kinder dasselbe hören wie Whisper. Das sollten 2 bis 3 Kinder blind vergleichen.

**Für Entwickler: Modelle, Parameter, Kosten (überspringen, wenn nur das Ergebnis zählt):**

```text
Endpoints (POST https://fal.run/<id>, key injected by proxy):
  fal-ai/elevenlabs/tts/multilingual-v2  {text, voice:"Sarah", language_code:"de", stability:0.75, similarity_boost:0.75, speed:1.0|0.7, previous_text?}
  fal-ai/elevenlabs/tts/eleven-v3        {text, voice:"Laura", language_code:"de", stability:0.5}   (no speed param)
  fal-ai/minimax/speech-2.6-hd           {prompt, language_boost:"German", output_format:"url", voice_setting:{voice_id:"Patient_Man", speed:1|0.9}}  pauses: <#0.4#>
  fal-ai/whisper                         {audio_url:data-URI, language:"de", chunk_level:"none"}  (recognition check)
Piper (local, free): de_DE-thorsten-high.onnx, length_scale 1.14 (normal) / 1.6 (slow), loudnorm I=-16, mp3 96k
  model: huggingface.co/rhasspy/piper-voices de/de_DE/thorsten/high, dataset CC0
Today: de_DE-thorsten-medium, length_scale 1.14, mp3 48k 22.05 kHz; slow = playbackRate .68 (web) / AVAudioPlayer.rate .75 (iOS)
  Dullness is the medium model, not the encoder: raw medium WAV measures the same (>5 kHz share spur -34 dB, wiese -24.5 dB).

Sibilant metric: RMS(highpass 5 kHz x2) - RMS(full), mean over spur/wiese/maeuse/strasse.
Whisper score normal: thorsten-medium 9/10, thorsten-high 9/10, el-v2 9/10, el-v3 6/10, minimax 9/10
Whisper score slow:   stretch .68 10/10 (both), el-v2 speed .7 10/10, thorsten length_scale 1.6 9/10

Cost: 188 words ≈ 1,475 chars/pass → normal+slow ≈ 2,950 chars ≈ $0.30 at $0.10/1k chars. 10 new words ≈ $0.02.
This study: 55 TTS calls, 447 chars (< $0.05). Whisper shown as $0/compute-second on fal (unverified).

Files: samples/<word>_<voice>_<variant>.mp3, whisper-check.json, fal-calls.jsonl (all payloads),
       tts.py / stt.py / pauses.py / piper_gen.py (scripts used), index.html (listening page source)
Proposed iOS interaction: tap = normal clip; second tap < 4 s = slow clip; replaces speak(slow:) rate tricks
  in mobile/ios/Kieselalarm/Practice.swift with a second bundled asset per word (<id>.mp3, <id>-slow.mp3).
```
