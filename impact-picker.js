const { CancellationTokenSource, QuickPickItemKind, Range, ThemeIcon, window, workspace } = require('vscode')
const { impact } = require('./impact')

function changes(repo, folder) {
  if (!repo) return []
  const { indexChanges, workingTreeChanges, untrackedChanges = [] } = repo.state
  const files = new Map()
  for (const { uri, status } of [...indexChanges, ...workingTreeChanges, ...untrackedChanges]) {
    // VS Code Git's INDEX_DELETED and DELETED have no local file to open.
    if (status === 2 || status === 6) {
      files.delete(uri.path)
      continue
    }
    if (workspace.getWorkspaceFolder(uri) === folder && /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/.test(uri.path)) {
      files.set(uri.path, uri)
    }
  }
  return [...files.values()]
}

function rows(items) {
  const tests = items.filter(site => site.test).length
  const list = []
  for (const [index, site] of items.entries()) {
    if (index === 0 || index === tests) {
      const label = site.test ? 'Tests · ' + tests : 'Verwendungen · ' + (items.length - tests)
      list.push({ kind: QuickPickItemKind.Separator, label })
    }
    const label = workspace.asRelativePath(site.uri)
    list.push({ site, label, description: 'Z. ' + (site.line + 1), detail: site.reason })
  }
  return list
}

async function runSelection(snapshot, items, tests, current, report) {
  const choices = items.filter(item => item.site?.test)
  const picked = await window.showQuickPick(choices, {
    canPickMany: true,
    title: 'Pulse · Gewählte Testdateien starten · Stopp beim ersten Fehler',
    placeHolder: 'Leertaste wählt aus · Eingabe führt Projektcode aus'
  })
  if (!picked?.length) return
  const focus = snapshot.entries[0]
  let passed = 0
  for (const { site } of picked) {
    if (!current() || !workspace.isTrusted || tests.current?.started) break
    const previous = tests.current?.version
    const here = site.origin.path === snapshot.document.uri.path
    const name = here ? focus.name : 'Git · ' + workspace.asRelativePath(site.origin)
    await tests.start(site.origin, site.uri, name, here ? focus.range.start.line : 0)
    const result = tests.current
    if (!result || result.version === previous || result.tone !== 'passed') break
    passed++
  }
  const done = passed === picked.length
  report('Pulse · ' + passed + '/' + picked.length + ' Dateien bestanden' + (done ? '' : ' · gestoppt'))
}

function showImpact(snapshot, git, tests, current, report) {
  const { document, entries } = snapshot
  const folder = workspace.getWorkspaceFolder(document.uri)
  if (!folder || document.uri.scheme !== 'file' || !workspace.isTrusted || !current()) return
  const files = changes(git?.getRepository(document.uri), folder)
  const scope = { iconPath: new ThemeIcon('git-compare'), tooltip: 'Gespeicherte Git-Änderungen in diesem Projekt' }
  const run = { iconPath: new ThemeIcon('beaker'), tooltip: 'Tests auswählen und mit Pulse starten' }
  const picker = window.createQuickPick()
  picker.matchOnDetail = true
  picker.matchOnDescription = true
  picker.placeholder = 'Filtern · Eingabe öffnet die Fundstelle · Esc schließt'
  let request
  let all = false

  async function load() {
    request?.cancel()
    request?.dispose()
    request = new CancellationTokenSource()
    const { token } = request
    picker.busy = true
    picker.items = []
    const title = all ? 'Git-Änderungen' : entries[0].name
    picker.title = 'Circuit · ' + title + ' · Suche …'
    scope.tooltip = all ? 'Zurück zum Fokus' : 'Git-Änderungen im Projekt'
    const buttons = files.length ? [scope] : []
    picker.buttons = buttons
    try {
      const result = await impact(snapshot, folder, all ? files : undefined, token)
      if (token.isCancellationRequested) return
      if (!current()) return picker.hide()
      const { items, notes } = result
      if (tests && items.some(item => item.test)) picker.buttons = [...buttons, run]
      const count = items.length ? items.length + ' Treffer' : 'Keine Treffer'
      picker.title = ['Circuit', title, count, ...notes].join(' · ')
      picker.items = rows(items)
    } catch (error) {
      if (!token.isCancellationRequested) {
        picker.title = 'Circuit · Verwendungen konnten nicht ermittelt werden'
        console.warn('Circuit · Auswirkungen', error.name, error.code)
      }
    } finally {
      if (!token.isCancellationRequested) picker.busy = false
    }
  }

  picker.onDidTriggerButton(button => {
    if (button === scope) {
      all = !all
      return load()
    }
    if (button !== run || !tests || picker.busy) return
    const items = picker.items
    picker.hide()
    runSelection(snapshot, items, tests, current, report).catch(error => report(error.message))
  })
  picker.onDidAccept(() => {
    const site = picker.selectedItems[0]?.site
    if (!site) return
    picker.hide()
    if (!current()) return report('Fokus geändert. Bitte Auswirkung erneut öffnen.')
    const selection = new Range(site.line, 0, site.line, 0)
    window.showTextDocument(site.uri, { selection, preview: true }).then(undefined, error => report(error.message))
  })
  picker.onDidHide(() => {
    request?.cancel()
    request?.dispose()
    picker.dispose()
  })
  picker.show()
  load()
}

module.exports = { showImpact }
