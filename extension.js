const { randomBytes } = require('node:crypto')
const { commands, EventEmitter, languages, Range, Uri, ViewColumn, window, workspace } = require('vscode')
const { node, functions, graph, adjacent, destination, supported, links } = require('./graph')
const { marksFor, watchGit } = require('./overlay')

function page(webview, media, sidebar) {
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
<body class="${sidebar ? 'sidebar' : 'panel'}">
  <header>
    <div class="brand"><img src="${url('wordmark.svg')}" alt="Zeile 30"><h1>Circuit</h1></div>
    <nav>
      <button id="follow" aria-pressed="true" title="Live Follow · Cursor folgen oder Fokus fixieren"><i></i>Live Follow</button>
      <button id="git" aria-pressed="true" title="Git-Änderungen ein- oder ausblenden">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="5" cy="4" r="2"/><circle cx="5" cy="16" r="2"/><circle cx="15" cy="4" r="2"/><path d="M5 6v8M15 6v1q0 4-5 4t-5 3"/></svg>Git</button>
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
  <footer>
    <div id="legend"><span class="new">Neu</span><span class="modified">Geändert</span><span class="error">Fehler</span></div>
    <span id="status" role="status">Öffne eine Codedatei.</span>
    <button id="pause" aria-pressed="false" title="Animation pausieren" aria-label="Animation pausieren">Ⅱ</button>
  </footer>
  <script nonce="${nonce}" src="${url('circuit.js')}"></script>
</body>
</html>`
}

async function resolve(entry) {
  const target = await destination(entry)
  if (!supported(target.uri)) throw new Error('Dieses Ziel ist keine lokale oder entfernte Codedatei.')
  return target
}

exports.activate = context => {
  const media = Uri.joinPath(context.extensionUri, 'media')
  const views = new Set()
  const inspected = new EventEmitter()
  context.subscriptions.push(inspected)
  let lastFunction
  const visible = () => [...views].some(view => view.visible)
  const send = data => {
    for (const view of views) if (view.visible) view.webview.postMessage(data)
  }
  const report = error => send({ note: error.message })
  let panel, editor = window.activeTextEditor
  let git, timer, overlayTimer, snapshot
  let revision = 0
  let overlayRevision = 0
  let follow = true
  let showGit = true

  function updateMarks() {
    clearTimeout(overlayTimer)
    const ticket = ++overlayRevision
    const current = snapshot
    if (!current || !visible()) return
    overlayTimer = setTimeout(async () => {
      try {
        const data = await marksFor(current.entries, showGit ? git : undefined)
        if (ticket === overlayRevision) send({ id: current.id, ...data })
      } catch (error) {
        if (ticket === overlayRevision) report(error)
      }
    }, 140)
  }

  function publish() {
    if (!snapshot) return
    const { id, entries, choices, selected, note, document } = snapshot
    send({
      id, selected, note, follow, showGit, translation: Boolean(snapshot.translation), file: workspace.asRelativePath(document.uri),
      choices: choices.map(item => item.name + ' · ' + (item.range.start.line + 1)),
      nodes: entries.map(({ index, parent, side, name, file, line, kind, expanded, item, cycle }) => ({
        index, parent, side, name, file, line, kind, expanded,
        expandable: !cycle && Boolean(item || kind === 'import')
      }))
    })
    updateMarks()
  }

  function append(entries, items, parent, side) {
    for (const item of items) {
      let ancestor = entries[parent]
      while (ancestor) {
        if (item.uri.toString() === ancestor.uri.toString() && item.scope.isEqual(ancestor.scope)) {
          item.cycle = true
          break
        }
        ancestor = entries[ancestor.parent]
      }
      entries.push({ ...item, index: entries.length, parent, side })
    }
  }

  async function draw(document, cursor, selection, force = false) {
    clearTimeout(timer)
    const id = ++revision
    const version = document.version
    const same = !snapshot?.translation && snapshot?.document === document && snapshot.version === version
    const choices = !force && same ? snapshot.choices :
      functions(await commands.executeCommand('vscode.executeDocumentSymbolProvider', document.uri) || [])
    if (id !== revision) return
    const selected = cursor ? choices.findLastIndex(item => item.range.contains(cursor)) :
      choices.findIndex(item => item.name === selection?.name && item.range.start.line === selection.range.start.line)
    if (!force && same && snapshot.selected === selected) return
    const { center, left, right, note } = await graph(document, choices[selected])
    if (id !== revision || !visible()) return
    if (document.version !== version) return schedule()
    const entries = [{ ...center, index: 0, side: 0 }]
    append(entries, left, 0, -1)
    append(entries, right, 0, 1)
    snapshot = { id, document, version, choices, selected, entries, note }
    const symbol = choices[selected]
    if (symbol) {
      lastFunction = Object.freeze({ uri: document.uri, name: symbol.name, position: symbol.selectionRange.start })
      inspected.fire(lastFunction)
    }
    publish()
  }

  function schedule(next = editor) {
    if (!next || next.document.isClosed || !supported(next.document.uri)) return
    editor = next
    if (!follow || !visible()) return
    clearTimeout(timer)
    timer = setTimeout(() => draw(next.document, next.selection.active).catch(report), 200)
  }

  // Return component names only. Imports, paths, source text and endpoints stay local.
  function languageContext(targets) {
    if (!workspace.isTrusted || !Array.isArray(targets)) return []
    const result = new Set()
    for (const target of targets.slice(0, 2)) {
      if (typeof target?.uri !== 'string' || !Number.isSafeInteger(target.line) || target.line < 0) continue
      const doc = workspace.textDocuments.find(item => item.uri.toString() === target.uri)
      if (!doc || !supported(doc.uri) || !workspace.getWorkspaceFolder(doc.uri) || target.line >= doc.lineCount) continue
      const file = doc.uri.path.split('/').pop()
      for (let i = Math.max(0, target.line - 3); i <= Math.min(doc.lineCount - 1, target.line + 3); i++) {
        const tag = doc.lineAt(i).text.slice(0, 200).match(/<([a-zA-Z][\w.-]{0,60})(?=[\s/>])/)
        if (tag) result.add(file + ' · ' + tag[1])
      }
      if (doc.lineCount <= 2500 && doc.offsetAt(doc.lineAt(doc.lineCount - 1).range.end) <= 200000) {
        for (const item of links(doc).imports) {
          const part = item.name.split('/').pop()
          if (/^[A-Z][\w.-]{0,70}\.vue$/.test(part)) result.add(file + ' → ' + part)
        }
      }
    }
    return [...result].slice(0, 6)
  }

  async function translations(config, key) {
    if (!workspace.isTrusted || typeof config !== 'string' || typeof key !== 'string') return
    clearTimeout(timer)
    const id = ++revision
    const locations = await commands.executeCommand('zeile30.radar.locations', config, key)
    if (id !== revision) return
    if (!Array.isArray(locations) || !locations.length) {
      return window.showInformationMessage('Circuit · Dieser Schlüssel ist nicht mehr im Radar.')
    }
    const items = locations.map(({ uri, start, end, kind, name }) => {
      const file = Uri.parse(uri, true)
      if (!supported(file) || !workspace.getWorkspaceFolder(file) || !['catalog','usage'].includes(kind) ||
          typeof name !== 'string' || ![start,end].every(pair => Array.isArray(pair) && pair.length === 2 &&
            pair.every(n => Number.isSafeInteger(n) && n >= 0))) throw new Error('Ungültige Radar-Fundstelle.')
      return node(name, file, new Range(start[0],start[1],end[0],end[1]), kind)
    })
    const { uri, range } = items[0]
    const document = await workspace.openTextDocument(uri)
    if (id !== revision) return
    const entries = [{ ...node(key, uri, range, 'translation'), index: 0, side: 0 }]
    append(entries, items.filter(item => item.kind === 'catalog'), 0, -1)
    append(entries, items.filter(item => item.kind === 'usage'), 0, 1)
    follow = false
    snapshot = { id, document, version: document.version, choices: [], selected: -1, entries, translation: { config, key } }
    open()
    publish()
  }

  async function refresh() {
    if (!follow && snapshot?.translation) return translations(snapshot.translation.config, snapshot.translation.key)
    if (follow && editor && !editor.document.isClosed && supported(editor.document.uri)) return draw(editor.document, editor.selection.active, undefined, true)
    if (snapshot) {
      const { document, choices, selected } = snapshot
      return draw(await workspace.openTextDocument(document.uri), undefined, choices[selected], true)
    }
    send({ note: 'Öffne eine Codedatei.' })
  }

  async function expand(entry) {
    if (entry.cycle || (!entry.item && entry.kind !== 'import')) return
    const current = snapshot
    if (entry.expanded !== undefined) {
      entry.expanded = !entry.expanded
    } else {
      let children
      if (entry.item) {
        children = await adjacent(entry.item, entry.side < 0)
      } else {
        const { uri } = await resolve(entry)
        children = uri.toString() === entry.uri.toString() ? [] : links(await workspace.openTextDocument(uri)).imports
      }
      if (current !== snapshot || entry.expanded !== undefined) return
      if (!children.length) return send({ note: 'Keine weiteren Verbindungen für ' + entry.name + '.' })
      append(current.entries, children, entry.index, entry.side)
      entry.expanded = true
    }
    publish()
  }

  async function receive(message, sidebar) {
    const action = message?.action
    if (action === 'ready') {
      send({ follow, showGit })
      if (!snapshot) return refresh()
      publish()
      return schedule()
    }
    if (action === 'switch') return sidebar ? open() : commands.executeCommand('zeile30.circuit.graph.focus')
    if (action === 'refresh') return refresh()
    if (action === 'git') {
      showGit = !showGit
      send({ showGit })
      return updateMarks()
    }
    if (action === 'follow') {
      follow = !follow
      send({ follow })
      if (follow) return refresh()
      clearTimeout(timer)
      revision++
      return
    }
    if (!snapshot || message?.id !== snapshot.id || !Number.isInteger(message.index)) return
    const { entries, choices, document, version } = snapshot
    const index = message.index
    if (action === 'choose' && (index === -1 || choices[index])) {
      follow = false
      send({ follow })
      return draw(await workspace.openTextDocument(document.uri), undefined, choices[index], true)
    }
    const entry = entries[index]
    if (!entry) return
    if (document.version !== version) return refresh()
    if (action === 'expand') return expand(entry)
    if (action === 'open' || action === 'wire') {
      const target = action === 'wire' ? entry.callSite || { uri: entry.uri, range: entry.range } : entry
      const { uri, range } = await resolve(target)
      await window.showTextDocument(uri, { selection: range, preview: false })
    }
  }

  function bind(view, sidebar) {
    views.add(view)
    view.webview.options = { enableScripts: true, localResourceRoots: [media] }
    const listener = view.webview.onDidReceiveMessage(message => receive(message, sidebar).catch(report))
    view.onDidDispose(() => {
      listener.dispose()
      views.delete(view)
      if (!sidebar) panel = undefined
      if (!views.size) {
        revision++
        overlayRevision++
        follow = true
        snapshot = undefined
        clearTimeout(timer)
        clearTimeout(overlayTimer)
      }
    })
    view.webview.html = page(view.webview, media, sidebar)
  }

  function open() {
    if (panel) return panel.reveal()
    panel = window.createWebviewPanel('zeile30.circuit', 'Zeile 30 · Circuit', ViewColumn.Active)
    panel.iconPath = { light: Uri.joinPath(media, 'circuit-light.svg'), dark: Uri.joinPath(media, 'circuit.svg') }
    bind(panel, false)
  }

  context.subscriptions.push(
    commands.registerCommand('zeile30.circuit.open', open),
    commands.registerCommand('zeile30.circuit.translations', translations),
    commands.registerCommand('zeile30.circuit.languageContext', languageContext),
    commands.registerCommand('zeile30.circuit.sidebar', () => commands.executeCommand('zeile30.circuit.graph.focus')),
    window.registerWebviewViewProvider('zeile30.circuit.graph', { resolveWebviewView(view) { bind(view, true) } }),
    window.onDidChangeActiveTextEditor(next => { if (next) schedule(next) }),
    window.onDidChangeTextEditorSelection(event => {
      if (event.textEditor === window.activeTextEditor) schedule(event.textEditor)
    }),
    workspace.onDidChangeTextDocument(event => {
      if (event.document === editor?.document && event.contentChanges.length) schedule()
    }),
    languages.onDidChangeDiagnostics(event => {
      if (snapshot && event.uris.some(uri => snapshot.entries.some(item => item.uri.toString() === uri.toString()))) updateMarks()
    }),
    { dispose: () => { clearTimeout(timer); clearTimeout(overlayTimer); panel?.dispose() } }
  )
  watchGit(context, updateMarks).then(api => { git = api; updateMarks() }).catch(report)
  return {
    getLastFunction: () => lastFunction,
    // Use only direct, unambiguous edges of the graph for this buffer version.
    targetAt(document, position) {
      if (snapshot?.document !== document || snapshot.version !== document.version || snapshot.translation) return
      const matches = snapshot.entries.filter(entry => entry.parent === 0 && entry.side === 1 &&
        entry.kind === 'function' && entry.callSite?.range.contains(position))
      if (matches.length === 1) return { uri: matches[0].uri, range: matches[0].range }
    },
    onDidInspect: inspected.event,
    async showCurrentFunction(name) {
      const current = window.activeTextEditor
      if (name && current) {
        const { document, selection } = current
        const symbols = await commands.executeCommand('vscode.executeDocumentSymbolProvider', document.uri)
        const distance = item => Math.abs(item.selectionRange.start.line - selection.active.line)
        const matches = functions(symbols || []).filter(item => item.name === name)
        const match = matches.sort((a, b) => distance(a) - distance(b))[0]
        if (!match) return window.showInformationMessage('Circuit · Funktion nicht gefunden. Die gespeicherte Position ist geöffnet.')
        const cursor = match.selectionRange.start
        await window.showTextDocument(document, { selection: new Range(cursor, cursor), preview: false })
      }
      await commands.executeCommand('zeile30.circuit.graph.focus')
      if (current && supported(current.document.uri)) {
        await draw(current.document, current.selection.active, undefined, true)
      }
    }
  }
}
