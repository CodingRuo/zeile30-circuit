const { randomBytes } = require('node:crypto')
const { Uri } = require('vscode')

function page(webview, media, sidebar, tests) {
  const nonce = randomBytes(18).toString('base64')
  const url = file => webview.asWebviewUri(Uri.joinPath(media, file))
  const asset = file => webview.asWebviewUri(Uri.joinPath(tests.media, file))
  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource}; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="stylesheet" href="${url('circuit.css')}">
  ${tests ? `<link rel="stylesheet" href="${asset('view.css')}">` : ''}
</head>
<body class="${sidebar ? 'sidebar' : 'panel'}">
  <header>
    <div class="brand"><img src="${url('wordmark.svg')}" alt="Zeile 30"><h1>Circuit</h1></div>
    <nav>
      <button id="follow" aria-pressed="true" title="Live Follow · Cursor folgen oder Fokus fixieren"><i></i>Live Follow</button>
      <button id="git" aria-pressed="true" title="Git-Änderungen ein- oder ausblenden">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="5" cy="4" r="2"/><circle cx="5" cy="16" r="2"/><circle cx="15" cy="4" r="2"/><path d="M5 6v8M15 6v1q0 4-5 4t-5 3"/></svg>Git</button>
      <button id="impact" hidden aria-label="Auswirkungen und Tests" title="Auswirkungen und Tests · Fokus oder Git-Änderungen">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="5" cy="10" r="2.5"/><circle cx="15" cy="4" r="2"/><circle cx="15" cy="16" r="2"/><path d="M7.5 10H10m3-6h-1q-2 0-2 2v8q0 2 2 2h1"/></svg>
        <span>Auswirkung</span>
      </button>
      <button id="refresh" aria-label="Aktualisieren" title="Aktualisieren">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M17 9a7 7 0 1 0-1 5 M17 4v6h-6"/></svg>
      </button>
      <button id="switch" title="${sidebar ? 'Großen Graphen öffnen' : 'Circuit in der Seitenleiste öffnen'}" aria-label="${sidebar ? 'Großen Graphen öffnen' : 'Circuit in der Seitenleiste öffnen'}">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="${sidebar ? 'M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5' : 'M2 3h16v14H2zM8 3v14'}"/></svg>
      </button>
    </nav>
  </header>
  <div class="source"><span id="file"></span><span id="branch"></span><select aria-label="Datei oder Funktion" disabled></select></div>
  <main id="canvas">
    <div id="world">
      <svg aria-hidden="true" id="wires"></svg>
      <div id="nodes"></div>
    </div>
    <div id="tools">
      <button id="minus" aria-label="Verkleinern" title="Verkleinern">−</button>
      <button id="scale" title="Originalgröße">100%</button>
      <button id="plus" aria-label="Vergrößern" title="Vergrößern">+</button>
      <button id="fit" title="Graph einpassen" aria-label="Graph einpassen">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5"/><circle cx="10" cy="10" r="2.5"/></svg>
      </button>
    </div>
    <svg id="map" aria-label="Minikarte"></svg>
  </main>
  <div id="call-path" hidden aria-label="Aufrufspur"></div>
  <div id="test-choice" hidden>
    <button id="path-mode" hidden></button>
    <span id="evidence"></span><button id="check-focus"></button><button id="choose-test"></button>
  </div>
  <div id="file-tests" hidden></div>
  <footer>
    <div id="legend"><span class="new">Neu</span><span class="modified">Geändert</span><span class="error">Fehler</span></div>
    <span id="status" role="status">Öffne eine Codedatei.</span>
    <button id="pause" aria-pressed="false" title="Animation pausieren" aria-label="Animation pausieren">Ⅱ</button>
  </footer>
  ${tests ? `<script nonce="${nonce}" src="${asset('view.js')}"></script>
  <script nonce="${nonce}" src="${url('tests.js')}"></script>` : ''}
  <script nonce="${nonce}" src="${url('circuit.js')}"></script>
</body>
</html>`
}

module.exports = { page }
