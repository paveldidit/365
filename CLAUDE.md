# Regeln für dieses Repo

Statische PWA unter `/365/` und Mac-Seite unter `/365/paket/`. Stand und Gründe: `STATUS.md`. Aussehen: `DESIGN.md`.

## Anonymität (hart)

- Das Repo ist öffentlich. Keine Namen, E-Mail-Adressen, Beziehungsangaben, echten Fotos oder echten Titel in Dateien, Commits, PRs oder Tests. Keine Links zu privaten Seiten, auch nicht zu Chat-Sitzungen.
- Vor dem ersten Commit einer Sitzung `git config user.email` prüfen: nur noreply-Adressen.
- Den Nutzer nie um echte Fotos bitten. Testbilder entstehen im Browser oder im Test.
- Fotos und Titel verlassen nie das Gerät. Die Content-Security-Policy in beiden `index.html` erlaubt keine fremden Server und wird nicht gelockert.

## Technik

- Kein Framework, kein Bundler. `scripts/build.mjs` kopiert `src/` nach `dist/`, liefert Schrift und pdf.js aus `node_modules` mit und schreibt Version und Dateiliste in den Service Worker.
- `src/shared/` wird für App und Mac-Seite getrennt kopiert, damit der Offline-Speicher der App dort nichts vermischt.
- Einfacher Code für Safari auf dem iPhone. Niemand kann laufend auf einem iPhone testen.
- IndexedDB (`src/app/storage.js`): vorhandene Speicher nie löschen oder umbenennen. App-Updates dürfen keine Fotos oder Titel verlieren.
- Ein Import schreibt erst alles neu und schaltet im letzten Schritt um.
- Tage: 1 bis 365 ohne Schaltjahr. Der 29. Februar ist intern `LEAP_DAY` (366), als Datei `0229.jpg`.
- `titles.txt`: `32: Text` ist ein Einzeltitel, jede andere Zeile der gemeinsame Titel.
- App-Texte auf Deutsch mit „du“, Dateinamen und Code auf Englisch.

## Tests

```bash
npm test                                   # Build und Unit-Tests
npx playwright test --trace off            # Browsertests (WebKit, Chromium)
npx playwright test --trace off full-size  # nur der Durchlauf mit 365 Bildern
```

- `PW_CHROMIUM=/pfad/zu/chromium` nutzt einen vorhandenen Chromium.
- Änderungen gehen über einen PR. Übernahme nur bei grünen Tests. Danach veröffentlicht der Workflow und prüft die echte Adresse.
- Nach sichtbaren Änderungen Screenshots ansehen und mit `DESIGN.md` vergleichen.

## Zusammenarbeit

- Der Nutzer entwickelt nicht selbst. Kurze Antworten auf Deutsch: Ergebnis zuerst, geprüft und ungeprüft trennen, nächster Schritt.
- „Fertig“ nur mit Beweis. Höchstens 5 offene Prüfungen für den Nutzer.
- Rückfragen bei Design, Verhalten, gespeicherten Daten, Kosten, Löschen oder neuen Diensten. Technik selbst entscheiden.
- Nach zwei gescheiterten Versuchen am selben Problem stoppen und einen anderen Weg vorschlagen.
