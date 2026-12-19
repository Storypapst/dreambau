# Kontextstudio

In Testmails über **Mehr → Kontextstudio** öffnen. Das Projekt oben rechts bestimmt den Arbeitsbereich. Privat und Test haben je Nutzer und Projekt getrennte Daten. Die Anmeldung und Projektfreigaben von Testmails gelten auch hier.

## Eigene Skills

1. Unter **Import & CLI** den lokalen Python-Scanner herunterladen. Er braucht Python 3.11 oder neuer und das Paket `tiktoken`. Die erste Nutzung kann die Tokenizer-Daten nachladen.
2. Im Terminal ausführen und die erzeugte JSON-Datei vor dem Import prüfen. Der Scanner sendet keine Daten an Dreambau. Er liest lokal installierte Skills und den ersten erkennbaren Katalog im jüngsten Sitzungsprotokoll. Alte oder unbekannte Formate können leere Werte liefern. Mit `--session DATEI` eine Sitzung bestimmen. Mit `--usage-days 14` optional lokale Chats mit Lesehinweisen zählen. Ein Hinweis beweist keine Ausführung.
3. Im gewünschten Profil importieren. Ein erneuter Import ersetzt das Inventar. Zuordnungen für identische Gruppen und Namen bleiben erhalten. Vorher mit **Metadaten sichern** exportieren.
4. Eine Zeile auf eine Ladeart ziehen oder deren Menü nutzen. Plus ergänzt die aktuelle Auswahl. Ein Häkchen entfernt sie. Archivieren erhält die Datei auf dem Gerät. Unter **Prompts** den Auftrag vor dem Kopieren prüfen. Die Auswahl geht als Anweisung in den kopierten Text ein. Das Studio installiert keine Skills und ändert keine globalen Einstellungen. Der Katalog stammt aus der gemessenen Sitzung und bleibt beim Umsortieren gleich.
5. Die letzten 50 gespeicherten Promptversionen je Profil stehen im Verlauf. Durch Auswahl und erneutes Speichern eine frühere Fassung wiederherstellen. Keine Zugangsdaten eintragen. Projekt- und Profilwechsel verwerfen ungespeicherte Eingaben und die temporäre Auswahl.

## Team

Projektberechtigte Testmails-Administratoren können nach Passkey-Anmeldung Arbeitsskills zuweisen. Mitglieder bestätigen den Erhalt ihrer eigenen Zuweisung. Die Bestätigung sagt nichts über Installation oder tatsächliche Aufrufe aus. Die Teamansicht liefert keine persönlichen Inventare, Prompts oder Chats. Die Anwendung speichert die Inhalte in der bestehenden SQLite-Datenbank. Sie sind nicht Ende-zu-Ende verschlüsselt.

## Betrieb

Die neue Tabelle wird beim Start angelegt. Beim Zurückrollen der Anwendung bleibt sie erhalten. Der Import ist auf 256 KiB und 600 Einträge begrenzt. Bei parallelen Änderungen schützt die Versionsprüfung vor Überschreiben. Entwurf vor dem Neuladen separat sichern.

## Startkatalog live prüfen

Unter ORISO → Privat zeigt ein gekoppelter Mac nach einer Archivänderung zunächst eine Schätzung aus der Skill-Zeile. Danach vergleicht er zwei frische CLI-Starts im lokalen ORISO-Ordner mit demselben Modell. Nur der Skill-Block wird mit o200k_base gezählt. Der lokale HTTP-Empfänger beendet die Anfrage vor der Inferenz. Die Differenz ist die Änderung des gesamten Skill-Katalogs für diesen Vorgang. Sie umfasst keine Gespräche, Projektregeln oder abgerechneten Tokens. Desktop und laufende Chats werden dadurch nicht bestätigt.

Der persönliche Archivdienst ruft scripts/context-live/live.py innerhalb seiner Sperre mit der aktuellen Versionsnummer, den Zeilen, der lokalen Pfadzuordnung und der bisherigen Archivfunktion auf. Der separate lokale Kontozugriff stellt über SSH die SQLite-Verbindung c und die geprüfte Benutzerkennung u für receipt-owner.py bereit. Nur Messzeit, Zähler, Zeilenindizes und Prüfstatus gehen zurück. Der Server akzeptiert den Nachweis nur für die aktuelle private Version. Andere Profile bleiben beim Import. Bei mehreren Änderungen innerhalb eines Abgleichs gilt die Summe. Bei sonstigen Katalogänderungen oder fehlender Vormessung entfällt der Vergleich. Die letzte Messung ist mit Uhrzeit ausgewiesen. Nach 45 Sekunden ohne Bestätigung prüft das Studio in längeren Abständen weiter.

## Codex Desktop

Im privaten ORISO-Profil ist der Desktop-Katalog die Hauptanzeige. Die CLI-Messung steht separat darunter. Nach dem Archivieren auf „Neuen Desktop-Chat starten“ warten. Im gleichen Projekt einen normalen Chat öffnen und eine Nachricht senden. Die Seite aktualisiert sich ohne Neuladen. Bei fehlendem Vergleich zeigt sie den beobachteten Zustand, ohne eine Einsparung zu behaupten.

Der gekoppelte Mac erkennt das Desktop-Konto über einen lokalen Hash in desktop-owner und liest den ersten vollständigen Skill-Block aus dem Startprotokoll. Abgezweigte Chats, Unteragenten, CLI, andere Konten und spätere Änderungen innerhalb eines Chats zählen nicht. Das Archiv gilt Mac-weit. Der letzte erkannte Hauptchat vor der Änderung bestimmt den Vergleich. Nach dem Abgleich hat der neueste passende Start Vorrang. Ein anderer Projektchat liefert höchstens den Einzelstand. Für die Differenz müssen Arbeitsverzeichnis, Laufzeitversion, Modell und Anbieter übereinstimmen und die übrigen Katalogzeilen vergleichbar sein. Mehrere gleichzeitig geänderte Skills teilen sich eine Gesamtdifferenz. Der Zähler verwendet o200k_base für den Katalogtext, keine abgerechneten Tokens.

Der Dienst sucht neue Protokolle an den letzten drei Kalendertagen. Er behält lokal bis zu 14 Tage lang Zeitpunkte, gehashte Zuordnungen und Zeilengrößen. Nur Version, Zeitpunkte, Status, Zeilenindizes und Zähler gehen an das Studio. Lokale Chattexte werden weder gespeichert noch übertragen. Ohne neue Desktop-Sitzung bleibt der Nachweis offen.
