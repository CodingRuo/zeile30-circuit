const fs = require('node:fs/promises')
const path = require('node:path')
const { commands, RelativePattern, workspace } = require('vscode')
const { literalSites } = require('./graph')
const { isTest } = require('./call-path')

const source = '**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts,vue,svelte,astro}'
const exclude = '**/{.git,node_modules,.cache,.nuxt,.next,.output,.vite,build,dist,coverage,vendor}/**'
const maxFiles = 2000
const maxSize = 192 * 1024
const maxBytes = 16 * 1024 * 1024

// A relative import identifies a file, not necessarily the selected export.
function moduleNames(files) {
  const names = new Map()
  function add(name, file) {
    names.set(name, names.has(name) ? undefined : file)
  }
  for (const file of files) {
    const stem = file.path.replace(/\.[^/.]+$/, '')
    add(stem, file)
    if (stem.endsWith('/index')) add(path.posix.dirname(stem), file)
    names.set(file.path, file)
  }
  return names
}

function collectImports(file, text, names, consumers) {
  const base = path.posix.dirname(file.path)
  const seen = new Set()
  let line = 0, offset = 0
  for (const { arg, index, api } of literalSites(text)) {
    if (api || !/^\.{1,2}\//.test(arg)) continue
    const target = names.get(path.posix.join(base, arg))
    if (!target || seen.has(target.path)) continue
    seen.add(target.path)
    while (offset < index) {
      if (text[offset] === '\n') line++
      offset++
    }
    if (!consumers.has(target.path)) consumers.set(target.path, [])
    consumers.get(target.path).push({ uri: file, line })
  }
}

async function imports(folder, token, notes) {
  const files = await workspace.findFiles(new RelativePattern(folder, source), exclude, maxFiles + 1, token)
  if (files.length > maxFiles) notes.add('Dateilimit erreicht')
  const candidates = files.slice(0, maxFiles).filter(uri =>
    uri.scheme === 'file' && workspace.getWorkspaceFolder(uri) === folder)
  const names = moduleNames(candidates)
  const consumers = new Map()
  const root = await fs.realpath(folder.uri.fsPath)
  const unsaved = new Map(workspace.textDocuments.filter(doc => doc.isDirty).map(doc => [doc.uri.path, doc]))
  let remaining = maxBytes
  async function inspect(uri) {
    if (token.isCancellationRequested) return
    try {
      const file = await fs.realpath(uri.fsPath)
      const relative = path.relative(root, file)
      if (relative.startsWith('..') || path.isAbsolute(relative)) return
      const info = await fs.stat(file)
      const doc = unsaved.get(uri.path)
      const size = doc ? doc.offsetAt(doc.lineAt(doc.lineCount - 1).range.end) * 2 : info.size
      if (!info.isFile() || size > maxSize || size > remaining) {
        notes.add('Große Dateien ausgelassen')
        return
      }
      remaining -= size
      const text = doc ? doc.getText() : await fs.readFile(file, 'utf8')
      if (!token.isCancellationRequested) collectImports(uri, text, names, consumers)
    } catch (error) {
      if (!['ENOENT', 'EPERM', 'EACCES', 'ELOOP'].includes(error.code)) throw error
      notes.add('Dateien nicht lesbar')
    }
  }

  // Keep the extension host available for other work between file batches.
  for (let i = 0; i < candidates.length && !token.isCancellationRequested; i += 6) {
    await Promise.all(candidates.slice(i, i + 6).map(inspect))
    if (remaining <= 0) {
      notes.add('Leselimit erreicht')
      break
    }
  }
  return consumers
}

async function references(document, symbol, notes) {
  // The provider command has no cancellation token. Ignore late replies.
  let timer
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => {
      notes.add('Zeitlimit für Referenzen')
      resolve([])
    }, 2000)
  })
  try {
    const request = commands.executeCommand('vscode.executeReferenceProvider', document.uri, symbol.selectionRange.start)
    const refs = await Promise.race([request, timeout])
    if (refs?.length > 1000) notes.add('Referenzlimit erreicht')
    return refs?.slice(0, 1000) || []
  } catch (error) {
    notes.add('Sprachdienst nicht verfügbar')
    console.warn('Circuit · Referenzen', error.name)
    return []
  } finally {
    clearTimeout(timer)
  }
}

async function impact(snapshot, folder, changed, token) {
  const { entries, choices, selected, document } = snapshot
  const symbol = !changed && choices[selected]
  const roots = changed || [document.uri]
  const notes = new Set()
  const sites = new Map()
  function add(uri, line, reason, origin = document.uri) {
    if (uri.scheme !== 'file' || workspace.getWorkspaceFolder(uri) !== folder || sites.has(uri.path)) return
    sites.set(uri.path, { uri, line, reason, origin, test: isTest(uri) })
  }
  for (const uri of roots) if (isTest(uri)) add(uri, 0, 'Testdatei', uri)
  if (symbol) {
    for (const entry of entries) {
      if (entry.parent !== 0 || entry.side !== -1) continue
      add(entry.uri, (entry.callSite?.range || entry.range).start.line, 'Aufruf · ' + symbol.name)
    }
    for (const ref of await references(document, symbol, notes)) {
      if (ref.uri.path !== document.uri.path || !symbol.selectionRange.contains(ref.range.start)) {
        add(ref.uri, ref.range.start.line, 'Referenz · ' + symbol.name)
      }
    }
  }
  if (token.isCancellationRequested) return
  const consumers = await imports(folder, token, notes)
  if (token.isCancellationRequested) return
  for (const root of roots) {
    for (const site of consumers.get(root.path) || []) {
      add(site.uri, site.line, 'Dateiimport · ' + path.posix.basename(root.path), root)
    }
  }
  for (const site of [...sites.values()]) {
    if (site.test) continue
    for (const next of consumers.get(site.uri.path) || []) {
      if (isTest(next.uri) && !sites.has(next.uri.path)) {
        add(next.uri, next.line, 'Indirekt über ' + workspace.asRelativePath(site.uri), site.origin)
      }
    }
  }
  const items = [...sites.values()].sort((a, b) => Number(b.test) - Number(a.test) || a.uri.path.localeCompare(b.uri.path))
  return { items, notes: [...notes] }
}

module.exports = { impact }
