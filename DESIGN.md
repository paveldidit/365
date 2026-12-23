# Gestaltung „Weinrot und Koralle“

Dunkles Weinrot, ein kräftiger Korallton, eckige Fotos (runde Ecken im Menü einschaltbar). Farbig, aber nicht grell und nicht verspielt. Keine Verläufe, keine Emojis, keine Schatten, kein helles Rosa als Fläche.

## Farben

Alle Werte stehen als Variablen in `src/shared/base.css` und gelten für App und Mac-Seite.

| Zweck | Wert |
|---|---|
| Grund | `#561226` |
| Flächen (Menü, Tafel) | `#6b1b33` |
| Eingabefelder | `#430c1c` |
| Leeres Foto, Fortschritt-Spur | `#7c2740` |
| Text, Datum | `#ffffff` |
| Nebentext, Hinweise | `#f6cdc3` |
| Linien / Feld- und Knopfrahmen | `#8d4357` / `#c9959f` |
| Akzent mit Text darauf | `#f0705f` mit `#3a0915` |
| Warntext / Löschknopf | `#ffb4a8` / `#c3202f` |
| Raster vorhanden / doppelt / fehlt | Akzent / weiß / Feldfarbe mit 2px Warntext-Rahmen |

Kontrast von Text mindestens 4,5:1. Ecken: Knöpfe und Felder 14px, Flächen 24px. Fotos eckig, mit „Runde Ecken“ 24px, kleines Foto 20px.

## Schrift

Outfit 400 und 600, selbst ausgeliefert. Größen wachsen mit der Systemschrift (`--u` in `src/shared/base.css`).

## Ansichten (Basis 390 × 844)

- **Tagesansicht:** Titel 28px/600, zentriert, etwa 76px von oben. Foto genau in der Mitte des Bildschirms, auch wenn es dafür etwas kleiner wird (Ausnahme: langer Titel in sehr großer Schrift), 342px breit, ohne Rahmen, eckig, nie beschnitten (nur „Runde Ecken“ rundet ab). 22px darunter das Datum, 19px, im Menü abschaltbar. Ganz unten „Weitere Fotos dieses Tages“ (Rahmen, 44px, 16px), im Querformat am Handy klein in der Ecke unten rechts. Sonst nichts.
- **Erster Start:** leere Fotofläche 210px, Überschrift 26px, Text 17px, unten „Fotos laden“ (Akzent, 52px) und „Anleitung“ (Rahmen).
- **Geladen:** an derselben Stelle das heutige Foto, echte Anzahl, „Foto von heute ansehen“.
- **Menü:** Fläche von unten über `rgba(30,4,12,0.6)`. Titelfeld, Schalter „Datum anzeigen“ (48 × 28px, rund, eingeschaltet im Akzent), Schalter „Runde Ecken“, Zeilen mit Trennlinien und Erklärung, „Alles löschen“ in Warnfarbe, „Fertig“.
- **Anleitung:** Seite auf dem Grund, Überschrift 26px, drei nummerierte Abschnitte, Nummern im Akzent, „Fertig“.
- **Querformat am Handy:** kleinerer Titel, damit das Foto groß bleibt.
- **Statusleiste am iPhone:** durchsichtig mit weißer Uhr (`black-translucent`). Ein Streifen im Grundton hält gescrollten Text von der Uhr fern.
- **Mac-Seite:** links 340px (Überschrift 34px, Auswahl, Titel, unten „ZIP speichern“ mit Größe), rechts Tafel mit Jahresraster, fehlende und doppelte Tage auch in Worten.
- **Icon:** „365“ in Outfit 600, Koralle auf Weinrot (`src/app/icons/icon.svg`, PNGs mit `scripts/make-icons.mjs`).
