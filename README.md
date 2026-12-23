# 365

Eine kleine Web-App, die jeden Tag das Foto zum Kalendertag zeigt.

- App: https://paveldidit.github.io/365/
- Fotopaket am Mac erstellen: https://paveldidit.github.io/365/paket/

Fotos und Titel bleiben auf dem Gerät. Es gibt keinen Server, keine Analyse und keine fremden Inhalte zur Laufzeit.

## Entwicklung

Voraussetzung: Node 22.

```bash
npm ci
npx playwright install webkit chromium
npm run check
npm run serve
```

`npm run serve` zeigt den letzten Stand von `npm run build` unter http://localhost:4365/365/.

Schrift: Hanken Grotesk (SIL Open Font License 1.1). PDF-Anzeige: pdf.js (Apache 2.0). Beide Lizenzen werden mit ausgeliefert.
