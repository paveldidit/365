# Gestaltung „Passepartout“

Ruhig und schlicht, wie eine Galerie. Keine Verläufe, keine Emojis, keine verspielten Elemente.

## Farben

| Zweck | Wert |
|---|---|
| Grund | `#dfe2e2` |
| Text | `#22282a` |
| Nebentext | `#454d4f`, Datum `#50585a`, Hinweise `#596163` |
| Weiß | `#ffffff` |
| Linien | `#d5d9da` |
| Feld- und Knopfrahmen | `#7d8688` |
| Warnfarbe, sparsam | `#a3301f` |
| Leeres Passepartout | `#eceeee` |
| Raster vorhanden / doppelt / fehlt | `#b4c1c4` / `#22282a` / weiß mit 2px `#a3301f` |

Kontrast mindestens 4,5:1. Ecken 4px. Schatten: `0 1px 2px rgba(28,34,36,0.16), 0 10px 26px rgba(28,34,36,0.12)`.

## Schrift

Hanken Grotesk 400 und 500, selbst ausgeliefert. Größen wachsen mit der Systemschrift (`--u` in `src/shared/base.css`).

## Ansichten (Basis 390 × 844)

- **Tagesansicht:** Titel 24px/500, zentriert, etwa 76px von oben. Foto genau in der Mitte des Bildschirms, auch wenn es dafür etwas kleiner wird (Ausnahme: langer Titel in sehr großer Schrift), weißer Rahmen 342px breit mit 20px Rand, nie beschnitten. 22px darunter das Datum, 16px, im Menü abschaltbar. Sonst nichts.
- **Erster Start:** leeres Passepartout 210px, Überschrift 26px, Text 17px, unten „Fotos laden“ (gefüllt, 52px) und „Anleitung“ (Rahmen).
- **Geladen:** dasselbe Passepartout mit dem heutigen Foto, echte Anzahl, „Foto von heute ansehen“.
- **Menü:** weiße Fläche von unten über `rgba(28,34,36,0.45)`. Titelfeld, Schalter „Datum anzeigen“ (48 × 28px, eckig), Zeilen mit Trennlinien und Erklärung, „Alles löschen“ in Warnfarbe, „Fertig“.
- **Anleitung:** weiße Seite, Überschrift 26px, drei nummerierte Abschnitte, „Fertig“.
- **Querformat am Handy:** kleinerer Titel, 12px Rand, damit das Foto groß bleibt.
- **Mac-Seite:** links 340px (Überschrift 34px, Auswahl, Titel, unten „ZIP speichern“ mit Größe), rechts weiße Tafel mit Jahresraster, fehlende und doppelte Tage auch in Worten.
- **Icon:** weißes Passepartout auf `#dfe2e2` (`src/app/icons/icon.svg`, PNGs mit `scripts/make-icons.mjs`).
