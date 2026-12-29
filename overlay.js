const { DiagnosticSeverity, extensions, languages, workspace } = require('vscode')

// VS Code's built-in Git extension exposes these values in its API v1 Status enum.
const added = new Set([1, 4, 7, 9]) // INDEX_ADDED, INDEX_COPIED, UNTRACKED, INTENT_TO_ADD

function changedLines(patch) {
  const edits = []
  let line
  for (const text of patch.split('\n')) {
    if (text.startsWith('@@')) {
      const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(text)
      // A zero-length hunk points between rows, after the last surviving line.
      line = match ? Math.max(0, Number(match[1]) - (match[2] === '0' ? 0 : 1)) : undefined
      continue
    }
    if (line === undefined) continue
    if (text.startsWith('+')) edits.push({ line: line++, add: true })
    else if (text.startsWith('-')) edits.push({ line, add: false })
    else if (text.startsWith(' ')) line++
  }
  return edits
}

function changeIn(entry, edits) {
  if (entry.kind === 'file') return 'modified'
  const { start, end } = entry.scope
  const inside = edits.filter(edit => edit.line >= start.line && edit.line <= end.line)
  if (!inside.length) return ''
  if (entry.kind !== 'http' && entry.kind !== 'import' &&
      inside.every(edit => edit.add) && inside.length === end.line - start.line + 1) return 'new'
  return 'modified'
}

function errorsIn(entry, diagnostics) {
  return diagnostics.filter(item => item.severity === DiagnosticSeverity.Error &&
    (entry.kind === 'file' || entry.scope.intersection(item.range))).length
}

function updateErrors(entries, marks, paths) {
  const diagnostics = new Map()
  let changed = false
  for (const entry of entries) {
    const key = entry.uri.toString()
    if (paths && !paths.has(key)) continue
    if (!diagnostics.has(key)) diagnostics.set(key, languages.getDiagnostics(entry.uri))
    const errors = errorsIn(entry, diagnostics.get(key))
    const mark = marks[entry.index]
    if (mark.errors === errors) continue
    mark.errors = errors
    changed = true
  }
  return changed
}

async function marksFor(entries, git) {
  const files = new Map()
  const marks = {}
  for (const entry of entries) {
    const key = entry.uri.toString()
    if (!files.has(key)) files.set(key, [])
    files.get(key).push(entry)
  }
  for (const [key, items] of files) {
    const { uri } = items[0]
    const repo = uri.scheme === 'file' ? git?.getRepository(uri) : undefined
    const state = repo?.state
    let change = ''
    let edits
    if (state) {
      const same = item => item.uri.toString() === key
      const tracked = state.indexChanges.find(same) || state.workingTreeChanges.find(same)
      if (state.mergeChanges.some(same)) change = 'conflict'
      else if (state.untrackedChanges?.some(same) || added.has(tracked?.status)) change = 'new'
      else if (tracked) {
        // Git compares saved lines. Do not assign those offsets to a dirty buffer.
        const dirty = workspace.textDocuments.some(doc => doc.isDirty && doc.uri.toString() === key)
        change = 'file'
        if (!dirty && state.HEAD?.commit) {
          try {
            const lines = changedLines(await repo.diffWithHEAD(uri.fsPath))
            if (lines.length) edits = lines
          } catch (error) {
            console.warn('Circuit · Git-Zeilenvergleich nicht verfügbar', error.message)
          }
        }
      }
    }
    for (const item of items) {
      marks[item.index] = { change: edits ? changeIn(item, edits) : change }
    }
  }
  // Diagnostics may change while Git is resolving a diff.
  updateErrors(entries, marks)
  const root = entries[0].uri
  const head = root.scheme === 'file' ? git?.getRepository(root)?.state.HEAD : undefined
  return { marks, branch: head?.name || head?.commit?.slice(0, 8) || '' }
}

async function watchGit(context, changed) {
  if (!workspace.isTrusted) return
  const extension = extensions.getExtension('vscode.git')
  if (!extension) return
  const builtin = await extension.activate()
  if (!builtin.enabled) return
  const api = builtin.getAPI(1)
  const listeners = new Map()
  function attach(repo) {
    listeners.set(repo, repo.state.onDidChange(changed))
    changed()
  }
  for (const repo of api.repositories) attach(repo)
  context.subscriptions.push(
    api.onDidOpenRepository(attach),
    api.onDidCloseRepository(repo => {
      listeners.get(repo)?.dispose()
      listeners.delete(repo)
      changed()
    }),
    { dispose() { for (const listener of listeners.values()) listener.dispose() } }
  )
  return api
}

module.exports = { marksFor, updateErrors, watchGit }
