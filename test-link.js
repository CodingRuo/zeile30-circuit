const path = require('node:path')
const { commands, CodeLens, EventEmitter, extensions, languages, Range,
  Uri, window, workspace } = require('vscode')

const { callPath, describePath, openPath, isTest } = require('./call-path')
const { suggested, pick } = require('./test-files')

async function linkTests(context, send, visible) {
  const pulse = extensions.getExtension('zeile30.zeile30-pulse')
  if (!pulse) return
  const tests = (await pulse.activate())?.fileTests
  if (!tests) return

  const lenses = new EventEmitter()
  let target, cached, lastEdit
  function changed() {
    lenses.fire()
    if (!visible()) return
    const candidate = target && {
      id: target.id, name: target.name, test: target.file && workspace.asRelativePath(target.file),
      evidence: target.evidence, path: target.path && describePath(target.path)
    }
    send({ type: 'fileTests', candidate, view: tests.current })
    if (!target?.symbol || target.loading || target.path || target.snapshot.stale ||
      !tests.isSource(target.document.uri) || isTest(target.document.uri)) return
    const current = target
    current.loading = true
    const active = () => visible() && current === target && !current.snapshot.stale
    callPath(current.snapshot, active).then(result => {
      if (!active()) return
      current.path = result
      changed()
    }).catch(error => console.warn('Circuit · Aufrufspur nicht verfügbar', error.name))
      .finally(() => { current.loading = false })
  }

  async function focus(snapshot, force) {
    const { document, entries, id, selected, choices } = snapshot
    const folder = workspace.getWorkspaceFolder(document.uri)
    if (!workspace.isTrusted || !folder || snapshot.translation || document.uri.scheme !== 'file' ||
      !/\.[cm]?[jt]sx?$|\.(vue|svelte|astro)$/.test(document.uri.path)) {
      target = undefined
      return changed()
    }
    const symbol = choices[selected]
    const line = symbol?.selectionRange.start.line ?? 0
    const current = { id, document, folder, symbol, line, name: entries[0].name, snapshot }
    target = current
    const callers = entries.filter(entry => entry.side === -1 && isTest(entry.uri) &&
      workspace.getWorkspaceFolder(entry.uri) === folder)
    const paths = new Set(callers.map(entry => entry.uri.toString()))
    if (paths.size === 1) {
      current.file = callers[0].uri
      current.evidence = 'Aufrufer im Graphen'
    } else if (!paths.size) {
      if (force || cached?.document !== document) cached = { document, file: suggested(document, folder) }
      current.file = await cached.file
      current.evidence = isTest(document.uri) ? 'Testdatei' : 'Namensvorschlag'
    }
    if (current === target) changed()
  }

  async function run(id, choose) {
    const current = target
    if (!current || current.id !== id || !visible() || !workspace.isTrusted || tests.current?.started) return
    const { document, folder, symbol, snapshot } = current
    const file = choose ? await pick(folder) : current.file
    if (!file || current !== target) return
    if (snapshot.stale || document.version !== snapshot.version || document.isClosed) {
      return window.showInformationMessage('Circuit · Graph aktualisieren und die Auswahl erneut prüfen.')
    }
    const edited = lastEdit?.document === document && symbol?.range.contains(lastEdit.position)
    const editor = window.activeTextEditor
    const cursor = editor?.document === document && editor.selection.active
    let line = current.line
    if (edited) line = lastEdit.position.line
    else if (cursor && symbol?.range.contains(cursor)) line = cursor.line
    return tests.start(document.uri, file, current.name, line)
  }

  context.subscriptions.push(lenses, tests.onDidChange(changed),
    workspace.onDidChangeTextDocument(event => {
      if (event.contentChanges.length && visible()) {
        lastEdit = { document: event.document, position: event.contentChanges[0].range.start }
        if (target?.path && [...target.path.chain, ...target.path.fork].some(item =>
          item.uri.toString() === event.document.uri.toString())) {
          target.path = undefined
          target.snapshot.stale = true
          changed()
        }
      }
    }),
    commands.registerCommand('zeile30.circuit.checkFocus', id => run(id, false)),
    languages.registerCodeLensProvider({ scheme: 'file' }, {
      onDidChangeCodeLenses: lenses.event,
      provideCodeLenses(document) {
        if (target?.document !== document || !target.symbol || !target.file || !visible() ||
          !workspace.isTrusted || target.symbol.selectionRange.start.line >= document.lineCount) return []
        const at = target.symbol.selectionRange.start
        return [new CodeLens(new Range(at, at), {
          title: '$(beaker) ' + path.basename(target.file.fsPath) + ' prüfen',
          tooltip: target.evidence + ' · ' + workspace.asRelativePath(target.file),
          command: 'zeile30.circuit.checkFocus', arguments: [target.id]
        })]
      }
    })
  )
  return {
    fileTests: tests,
    media: Uri.joinPath(pulse.extensionUri, 'media', 'file-tests'),
    focus, changed,
    clear() { cached = target = lastEdit = undefined; lenses.fire() },
    receive(message) {
      if (message.action === 'openPath' && target && target.id === message.id && !target.snapshot.stale) {
        return openPath(target.path, message.index)
      }
      if (message.action === 'checkFocus') return run(message.id, false)
      if (message.action === 'chooseTest') return run(message.id, true)
      return tests.act(message)
    }
  }
}

module.exports = { linkTests }
