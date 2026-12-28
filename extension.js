const { randomBytes } = require('node:crypto')
const { commands, Uri, ViewColumn, window, workspace } = require('vscode')
const { functions, graph } = require('./graph')

function page(webview, media) {
  const nonce = randomBytes(18).toString('base64')
  const url = file => webview.asWebviewUri(Uri.joinPath(media, file))
  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource}; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="stylesheet" href="${url('circuit.css')}">
</head>
<body>
  <header>
    <div><img src="${url('wordmark.svg')}" alt="Zeile 30"><h1>Circuit</h1></div>
    <nav>
      <select aria-label="Datei oder Funktion" disabled></select>
      <button id="refresh" aria-label="Aktualisieren" title="Aktualisieren">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M17 9a7 7 0 1 0-1 5 M17 4v6h-6"/></svg>
      </button>
    </nav>
  </header>
  <p id="file"></p>
  <main>
    <div id="canvas">
      <div id="labels"><h2></h2><h2>Fokus</h2><h2></h2></div>
      <div id="graph">
        <svg aria-hidden="true" id="wires"></svg>
        <section id="left"></section><section id="center"></section><section id="right"></section>
      </div>
    </div>
  </main>
  <footer>
    <span id="status" role="status">Symbole werden gelesen …</span>
    <button id="pause" aria-pressed="false">Animation pausieren</button>
  </footer>
  <script nonce="${nonce}" src="${url('circuit.js')}"></script>
</body>
</html>`
}

async function jump(target) {
  let { uri, range } = target
  if (target.kind === 'import') {
    const results = await commands.executeCommand('vscode.executeDefinitionProvider', uri, range.start)
    const definition = results?.[0]
    if (definition) {
      uri = definition.targetUri || definition.uri
      range = definition.targetSelectionRange || definition.targetRange || definition.range
    }
  }
  if (uri.scheme !== 'file' && uri.scheme !== 'vscode-remote' && uri.scheme !== 'untitled') {
    return window.showInformationMessage('Circuit · Dieses Ziel ist keine lokale oder entfernte Codedatei.')
  }
  await window.showTextDocument(uri, { selection: range, preview: false })
}

exports.activate = context => {
  const media = Uri.joinPath(context.extensionUri, 'media')
  let panel
  let uri
  let cursor
  let version
  let choices = []
  let targets = []
  let selected = -1
  let revision = 0
  let focusCursor = true

  async function draw() {
    const id = ++revision
    const document = await workspace.openTextDocument(uri)
    const before = document.version
    const symbols = await commands.executeCommand('vscode.executeDocumentSymbolProvider', document.uri)
    if (id !== revision) return
    const next = functions(symbols || [])
    const previous = choices[selected]
    let index = -1
    if (focusCursor) index = next.findLastIndex(item => item.range.contains(cursor))
    else if (previous) {
      index = next.findIndex(item => item.name === previous.name && item.range.start.line === previous.range.start.line)
    }
    const data = await graph(document, next[index])
    if (id !== revision || !panel) return
    if (document.version !== before) throw new Error('Datei geändert. Bitte aktualisieren.')
    focusCursor = false
    choices = next
    selected = index
    version = before
    targets = []
    function describe(item) {
      const index = targets.push(item) - 1
      return { index, name: item.name, file: item.file, line: item.line, kind: item.kind }
    }
    await panel.webview.postMessage({
      id, selected, file: workspace.asRelativePath(uri),
      choices: choices.map(item => item.name + ' · ' + (item.range.start.line + 1)),
      center: describe(data.center), left: data.left.map(describe), right: data.right.map(describe),
      note: data.note
    })
  }

  async function receive(message) {
    if (message?.action === 'ready' || message?.action === 'refresh') return draw()
    if (message?.id !== revision || !Number.isInteger(message.index)) return
    if (message.action === 'choose' && (message.index === -1 || choices[message.index])) {
      selected = message.index
      return draw()
    }
    if (message.action === 'open' && targets[message.index]) {
      const source = await workspace.openTextDocument(uri)
      if (source.version !== version) return draw()
      return jump(targets[message.index])
    }
  }

  function report(error) {
    panel?.webview.postMessage({ error: error.message })
  }

  function open() {
    const editor = window.activeTextEditor
    if (!editor) return window.showInformationMessage('Circuit · Öffne zuerst eine Quellcodedatei.')
    uri = editor.document.uri
    cursor = editor.selection.active
    focusCursor = true
    if (panel) {
      panel.reveal()
      return draw().catch(report)
    }
    choices = []
    targets = []
    selected = -1
    panel = window.createWebviewPanel('zeile30.circuit', 'Zeile 30 · Circuit', ViewColumn.Active,
      { enableScripts: true, localResourceRoots: [media] })
    panel.onDidDispose(() => {
      revision++
      panel = undefined
      choices = []
      targets = []
    })
    panel.webview.onDidReceiveMessage(message => receive(message).catch(report))
    panel.webview.html = page(panel.webview, media)
  }

  context.subscriptions.push(commands.registerCommand('zeile30.circuit.open', open),
    { dispose: () => panel?.dispose() })
}
