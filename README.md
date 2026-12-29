# Zeile 30 Circuit

Circuit zeigt dir beim Coden, wer die aktuelle Funktion aufruft und welche Funktionen oder HTTP-Ziele sie selbst verwendet. In der Seitenleiste folgt der Graph dem Cursor. Im großen Editor kannst du Verbindungen über mehrere Ebenen verfolgen.

![Schaltplan einer TypeScript-Funktion](docs/preview.png)

[Helle Darstellung](https://github.com/CodingRuo/zeile30-circuit/blob/main/docs/kalkstein.png)

## Aufrufspur

Zeile 30 Theme 2.0 kann eindeutige direkte Aufrufe aus dem bereits geladenen Graphen für die Aufrufspur verwenden. Die Dokumentversion muss übereinstimmen.

## Welche Dateien und Tests betreffen meine Änderungen?

1. Öffne in Circuit **Auswirkungen und Tests** über das Verzweigungssymbol neben Git. In der großen Ansicht heißt der Knopf **Auswirkung**. Mit dem Git-Symbol oben in der Trefferliste wechselst du von der aktuellen Funktion oder Datei zu den gespeicherten Codeänderungen im Repository.
2. Filtere nach Datei oder Begründung. **Eingabe** öffnet die Fundstelle, **Esc** schließt die Liste. Pro Datei siehst du einen Treffer. Direkte Aufrufe und Referenzen haben Vorrang vor Dateiimporten.
3. Mit [Pulse](https://github.com/CodingRuo/zeile30-pulse) kannst du über das Reagenzglas eine oder mehrere Testdateien wählen. **OK** startet die markierten Dateien der Reihe nach. Beim ersten Fehler, Abbruch oder unvollständigen Ergebnis stoppt der Lauf. Der letzte Dateibericht bleibt sichtbar.

Die Suche startet nur auf Anforderung in einem vertrauenswürdigen lokalen Projekt. Sie nutzt den Sprachdienst für die ausgewählte Funktion und sucht zusätzlich nach relativen Importen. Bei Tests folgt sie auch einem Zwischenschritt. Ein Dateiimport kann ein anderes Symbol derselben Datei betreffen. Aliase, dynamische Pfade, gelöschte Dateien und weiter entfernte Aufrufe können fehlen. Die Treffer sind Hinweise für die Auswahl und belegen keine Testabdeckung.

Circuit wartet bis zu zwei Sekunden auf Referenzen und berücksichtigt bis zu 1.000 davon. Für die Importsuche liest es höchstens 2.000 Quelldateien mit jeweils bis zu 192 KiB und insgesamt bis zu 16 MiB. Bei erreichten Grenzen steht ein Hinweis im Titel. Es entsteht kein dauerhafter Index.

## Änderungen mit Pulse prüfen

1. Öffne die Circuit-Seitenleiste und setze den Cursor in eine Funktion. Speichere deine Änderung.
2. Klicke über der Funktion oder in der Seitenleiste auf die Testdatei. **Aufrufer im Graphen** bedeutet, dass die Datei im geladenen Aufrufgraphen vorkommt. Ein **Namensvorschlag** beruht allein auf dem Dateinamen. Beides ist kein Nachweis der Testabdeckung.
3. Mit **Andere …** oder **Test wählen …** kannst du eine Datei selbst wählen. Die Bestätigung startet den Lauf. Die Liste zeigt bis zu 200 Dateien. Über den Dateidialog erreichst du weitere.
4. Klicke auf einen Test für den Sprung zum ersten gemeldeten Fehler in der Datei oder zum Testanfang. **Zur Änderung** führt zur Quelle zurück. Speichere deine Korrektur und wähle **Wiederholen** beim betroffenen Test. **Datei prüfen** startet alle Tests der gewählten Datei.

Die kompakte Seitenleiste folgt beim Prüfen der Quelle bis zu drei Aufrufer-Ebenen. An der ersten Verzweigung zeigt sie bis zu drei Aufrufer. **Alle Knoten** öffnet die vollständige Graphenansicht mit Git-Markierungen und ausklappbaren Verbindungen. Der Testbericht bleibt beim Navigieren dem vorherigen Lauf zugeordnet.

Voraussetzung ist [Pulse](https://github.com/CodingRuo/zeile30-pulse) ab 2.5 in einem vertrauenswürdigen lokalen Projekt mit Node.js und vorhandenem Vitest oder Vite+. Ein Klick startet Projektcode. Prüfe deshalb, welche Testdatei du auswählst. Circuit löst beim Tippen keine Tests aus.

## Öffnen und navigieren

1. Setze den Cursor in eine Funktion. Klicke links auf das Circuit-Symbol oder wähle **Zeile 30 · Circuit-Seitenleiste anzeigen** in der Befehlspalette.
2. **Live Follow** folgt dem Cursor. Klicke darauf oder wähle eine Funktion bzw. die **Dateiübersicht**, um den Fokus zu fixieren. Ein erneuter Klick auf **Live Follow** löst die Fixierung.
3. Über **+** und **−** am Knoten klappst du weitere Aufrufer, Aufrufe oder Importe auf und zu. Bei einem Zyklus endet der Pfad. Der Pfeil im Kopfbereich aktualisiert den Graphen.
4. Öffne den großen Graphen über die vier Ecken oben rechts oder mit **Zeile 30 · Circuit öffnen** im Kontextmenü des Editors. Ein Klick auf eine Funktion springt zur Definition. Ein Klick auf die Leitung führt zur ersten gemeldeten Aufrufstelle.
5. Ziehe einen Knoten oder den Hintergrund. Zoome mit dem Mausrad oder den Tasten unten links. Klicke auf die Prozentzahl für Originalgröße, auf das Rahmensymbol zum Einpassen oder in die Minikarte zum Navigieren.

Die Ansichten teilen sich den Fokus und die aufgeklappten Pfade. Die Pausentaste stoppt die Lichtspuren. Circuit berücksichtigt reduzierte Bewegung und das Farbschema von VS Code.

## Git und Fehler

- **Grün** kennzeichnet neue Dateien und vollständig hinzugefügte Funktionen. **Orange** markiert Änderungen seit HEAD, einschließlich vorgemerkter Änderungen. Die Zuordnung zu Funktionen erfolgt anhand der geänderten Zeilen auf der Festplatte. Bei einem ungespeicherten Puffer oder fehlendem Zeilenvergleich steht gegebenenfalls nur **Datei geändert**.
- **Rot** kennzeichnet Git-Konflikte und Fehler, die VS Code für den jeweiligen Bereich meldet. Die Leitung zum betroffenen Knoten leuchtet rot. Der Git-Schalter blendet die Git-Markierungen aus. Fehler bleiben sichtbar.

Git erfordert ein vertrauenswürdiges lokales Projekt und die aktive integrierte Git-Erweiterung. Circuit verändert weder Dateien noch den Git-Index. Die Erweiterung führt keinen Projektcode aus, kontaktiert keine HTTP-Ziele und sendet keine Telemetrie. Die Webview lädt nur lokale Ressourcen.

## Was wird erkannt?

Wähle in **Language Radar 2.0** bei einem Schlüssel **Verwendungen**. Circuit zeigt links die Sprachkataloge und rechts die statisch gefundenen Verwendungen. Ein Klick öffnet die Stelle. Mit **Aktualisieren** lädst du den aktuellen Radar-Stand. **Live Follow** wechselt zurück zur Cursoransicht.

- Die **Funktionsansicht** nutzt die Dokumentsymbole und die Aufrufhierarchie des aktiven Sprachdienstes. Dieser entscheidet, welche Aufrufe und Diagnosen verfügbar sind.
- Die **Dateiübersicht** erkennt gängige Importformen einschließlich Komponenten sowie direkt als Text angegebene Ziele für `fetch`, `$fetch`, `useFetch` und HTTP-Methoden von `axios` in JavaScript, TypeScript, JSX, TSX, Vue, Svelte und Astro. Importknoten springen zur Definition, soweit der Sprachdienst sie liefert, sonst zur Importstelle.
- **HTTP** führt zur Aufrufstelle. Die Erkennung folgt Textmustern. Dynamische URLs und indirekte Aufrufe können fehlen. Abfrageparameter und Fragmente werden in der Anzeige weggelassen.

Mit installiertem Launchpad ab Version 2.0 können Name und Position der zuletzt im Graphen betrachteten Funktion im lokalen Projektverlauf erscheinen. Launchpad speichert dabei weder Quelltext noch Ausgaben.

Für **Language Radar 2.1** ermittelt Circuit bis zu sechs Datei-, Element- und Komponentennamen aus höchstens zwei geöffneten Dokumenten. Radar zeigt diese Angaben vor der Übermittlung an das ausgewählte Modell an. Circuit übergibt keinen Quelltext.

## Lokal bauen

Das Paket benötigt keine Laufzeitabhängigkeiten. Für ein eigenes VSIX mit dem [offiziellen Packwerkzeug](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) im Stammordner ausführen.

```sh
npx @vscode/vsce@4.1.1 package --no-dependencies
```

## Lizenz

Der Code steht unter der MIT-Lizenz. Name, Marken und Logos von Zeile 30 sind ausgenommen. Die Einzelheiten stehen in der [Lizenz](https://github.com/CodingRuo/zeile30-circuit/blob/main/LICENSE).
