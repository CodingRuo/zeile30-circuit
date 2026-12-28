# Zeile 30 Circuit

Ein animierter Schaltplan für den Code im aktiven Editor. Links siehst du die Aufrufer, in der Mitte die ausgewählte Funktion und rechts ihre direkten Aufrufe und erkannten HTTP-Ziele.

![Schaltplan einer TypeScript-Funktion](docs/preview.png)

[Helle Darstellung](https://github.com/CodingRuo/zeile30-circuit/blob/main/docs/kalkstein.png)

## Öffnen

1. Setze den Cursor in eine Funktion und wähle **Zeile 30 · Circuit öffnen** im Kontextmenü des Editors oder in der Befehlspalette.
2. Wähle oben eine Funktion oder **Dateiübersicht**. Ein Klick auf einen Knoten springt in den Code. Das Pfeilsymbol aktualisiert den Schaltplan nach Änderungen.
3. Über **Animation pausieren** hältst du die Lichtspuren an. Circuit berücksichtigt reduzierte Bewegung und das Farbschema von VS Code.

## Was wird erkannt?

- Die **Funktionsansicht** nutzt die Dokumentsymbole und die Aufrufhierarchie des aktiven Sprachdienstes. Sie zeigt eine Ebene pro Richtung. Der Sprachdienst entscheidet, welche Aufrufe er auflösen kann.
- Die **Dateiübersicht** erkennt gängige Importformen einschließlich Komponenten sowie direkt als Text angegebene Ziele für `fetch`, `$fetch`, `useFetch` und HTTP-Methoden von `axios` in JavaScript, TypeScript, JSX, TSX, Vue, Svelte und Astro. Importknoten springen zur Definition, soweit der Sprachdienst sie liefert, sonst zur Importstelle.
- **HTTP** führt zur Aufrufstelle. Die Erkennung folgt Textmustern. Dynamische URLs und indirekte Aufrufe können fehlen. Abfrageparameter und Fragmente werden in der Anzeige weggelassen.

Das Diagramm ist eine Momentaufnahme. Circuit führt keinen Projektcode aus, kontaktiert keine API-Ziele und sendet keine Telemetrie. Die Webview lädt nur lokale Ressourcen.

## Lokal bauen

Das Paket benötigt keine Laufzeitabhängigkeiten. Für ein eigenes VSIX mit dem [offiziellen Packwerkzeug](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) im Stammordner ausführen.

```sh
npx @vscode/vsce@4.1.1 package --no-dependencies
```

## Lizenz

Der Code steht unter der MIT-Lizenz. Name, Marken und Logos von Zeile 30 sind ausgenommen. Die Einzelheiten stehen in der [Lizenz](https://github.com/CodingRuo/zeile30-circuit/blob/main/LICENSE).
