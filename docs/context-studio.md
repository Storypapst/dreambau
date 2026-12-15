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
