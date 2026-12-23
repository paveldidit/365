# Stand

App und Mac-Seite sind veröffentlicht: https://paveldidit.github.io/365/ und https://paveldidit.github.io/365/paket/. Jede Übernahme in `main` veröffentlicht automatisch, wenn die Tests grün sind.

## Was gilt und warum

- **Kein Server, keine Push-Nachrichten.** Web Push bräuchte einen Server. Die tägliche Erinnerung läuft über „Kurzbefehle“.
- **ZIP über „Dateien“.** Safari auf iOS kann nicht als Ziel zum Teilen dienen.
- **Zuerst installieren.** Safari und die installierte App können getrennte Speicher haben. Safari auf dem iPhone zeigt deshalb zuerst einen Hinweis.
- **Paketgröße höchstens 92 MB.** Signal nimmt je nach Quelle 100 oder 200 MB je Datei an. Große Fotos werden nur so weit verkleinert wie nötig.
- **Fehlender Tag:** das letzte Foto davor, mit dessen Titel.
- **Unpassende Dateien in einer ZIP** werden genannt und ausgelassen. Ist kein Foto brauchbar oder die ZIP beschädigt, bleibt der alte Stand.
- **Neue ZIP ohne `titles.txt`:** Der gemeinsame Titel bleibt, Einzeltitel entfallen.
- **Datum unter dem Foto** ist im Menü abschaltbar. Die Einstellung bleibt bei neuen Fotos erhalten, „Alles löschen“ setzt sie zurück.
- **Fotos sind eckig.** „Runde Ecken“ ist im Menü einschaltbar und verhält sich beim Speichern wie das Datum.
- **„Weitere Fotos dieses Tages“** öffnet die Suche von Google Fotos nach Tag und Monat, zum Beispiel „23. Dezember“. Übertragen wird nur das Datum, und erst beim Tippen. Google dokumentiert diese Adresse nicht. Ob sie am iPhone die App öffnet und alle Jahre zeigt, ist ungeprüft.
- **Änderungsdatum** einer Datei wird auf der Mac-Seite nie als Tag benutzt.
- **Safari am Mac** kann die gespeicherte ZIP sofort entpacken. Die Seite erklärt den Ausweg.
- **Design „Weinrot und Koralle“:** aus neun Entwürfen gewählt. Das frühere hellgraue Design wirkte zu langweilig, helles Rosa und ein verspieltes Icon waren nicht gewünscht.

## Geprüft

Unit-Tests und Browsertests in WebKit (iPhone-Größe) und Chromium (Pixel-Größe), auch mit 365 Bildern in realistischer Größe. Der Workflow prüft nach jeder Veröffentlichung die echte Adresse.

Am Pixel vom Nutzer geprüft und in Ordnung (23.12.2026): Testpaket laden, Neustart, Flugmodus.

## Offene Prüfungen (echte Geräte)

1. iPhone: installieren, Uhr oben gut lesbar, ZIP aus Signal sichern und auswählen.
2. iPhone: 365 Bilder laden, nach Neustart noch da.
3. iPhone: langer Druck auf den Titel öffnet das Menü.
4. iPhone: tägliche Mitteilung über „Kurzbefehle“, Menünamen vergleichen.
5. iPhone: „Weitere Fotos dieses Tages“ öffnet Google Fotos mit Fotos dieses Tages aus allen Jahren.

„Tageszeit“ und „Mitteilung anzeigen“ stehen so in Apples Anleitung, „Teilen“ in den Signal-Übersetzungen. Die übrigen Menünamen stammen aus Fachartikeln. Nichts davon wurde am iPhone ausprobiert. Was ein Tipp auf die Mitteilung öffnet, ist nicht belegt und wird nicht behauptet.

## Nächster Schritt

Einmalig die Prüfungen am iPhone.
