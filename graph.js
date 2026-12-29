const { commands, Range, SymbolKind } = require('vscode')
const { basename } = require('node:path')

function functions(symbols) {
  const result = []
  for (const symbol of symbols) {
    if ([SymbolKind.Function, SymbolKind.Method, SymbolKind.Constructor].includes(symbol.kind)) {
      const range = symbol.range || symbol.location.range
      result.push({ name: symbol.name, range, selectionRange: symbol.selectionRange || range })
    }
    if (symbol.children) result.push(...functions(symbol.children))
  }
  return result
}

function node(name, uri, range, kind, scope = range) {
  return { name, uri, range, scope, kind, file: basename(uri.path), line: range.start.line + 1 }
}

function* literalSites(text) {
  // Skip comments and quoted examples once, even while the user is still typing.
  const opening = /\/\/[^\n\r]*|\/\*|["'`]/g
  let match
  while ((match = opening.exec(text))) {
    const quote = match[0]
    if (quote.startsWith('//')) continue
    if (quote === '/*') {
      const end = text.indexOf('*/', opening.lastIndex)
      if (end === -1) return
      opening.lastIndex = end + 2
      continue
    }
    const start = opening.lastIndex
    let end = start
    while (end < text.length && text[end] !== quote) {
      if (quote !== '`' && (text[end] === '\n' || text[end] === '\r')) break
      end += text[end] === '\\' ? 2 : 1
    }
    opening.lastIndex = end + 1
    if (text[end] !== quote) continue
    const arg = text.slice(start, end)
    if (!arg || arg.includes('${')) continue
    const before = text.slice(Math.max(0, match.index - 160), match.index)
    const source = /\b(?:from|import|(?:require|import)\s*\()\s*$/.test(before)
    const api = before.match(/\b(fetch|useFetch|axios\.(?:get|put|post|patch|delete))\s*(?:<[^<>]*>)?\s*\(\s*$/)
    if (!source && !api) continue
    // import('./page-' + name) does not identify a file.
    if (/^\s*\+/.test(text.slice(end + 1))) continue
    yield { arg, index: start, api: api?.[1] }
  }
}

function links(document, range) {
  const imports = []
  const endpoints = []
  if (!['javascript', 'typescript', 'javascriptreact', 'typescriptreact', 'vue', 'svelte', 'astro'].includes(document.languageId)) {
    return { imports, endpoints }
  }
  const offset = range ? document.offsetAt(range.start) : 0
  for (const { arg, index, api } of literalSites(document.getText(range))) {
    const start = offset + index
    const location = new Range(document.positionAt(start), document.positionAt(start + arg.length))
    if (!api) {
      imports.push(node(arg, document.uri, location, 'import'))
    } else {
      const label = arg.split(/[?#]/)[0].replace(/^(https?:\/\/)[^/]*@/i, '$1')
      endpoints.push(node(label || api, document.uri, location, 'http'))
    }
  }
  return { imports, endpoints }
}

async function graph(document, symbol) {
  const uri = document.uri
  if (!symbol) {
    const { imports, endpoints } = links(document)
    return {
      center: node(basename(uri.path), uri, document.lineAt(0).range, 'file'),
      left: imports, right: endpoints
    }
  }

  const center = node(symbol.name, uri, symbol.selectionRange, 'function', symbol.range)
  const { endpoints } = links(document, symbol.range)
  const items = await commands.executeCommand('vscode.prepareCallHierarchy', uri, symbol.selectionRange.start)
  if (!items?.length) {
    return { center, left: [], right: endpoints, note: 'Keine Aufrufhierarchie vom Sprachdienst.' }
  }
  const left = await adjacent(items[0], true)
  const right = await adjacent(items[0], false)
  return { center, left, right: [...right, ...endpoints] }
}

async function adjacent(item, incoming) {
  const command = incoming ? 'vscode.provideIncomingCalls' : 'vscode.provideOutgoingCalls'
  const calls = await commands.executeCommand(command, item)
  return (calls || []).map(call => {
    const subject = incoming ? call.from : call.to
    const entry = node(subject.name, subject.uri, subject.selectionRange, incoming ? 'caller' : 'function', subject.range)
    // Keep the provider's original item in the extension host for the next hop.
    entry.item = subject
    if (call.fromRanges?.length) {
      entry.callSite = { uri: incoming ? subject.uri : item.uri, range: call.fromRanges[0] }
    }
    return entry
  })
}

async function destination(entry) {
  if (entry.kind !== 'import') return entry
  const results = await commands.executeCommand('vscode.executeDefinitionProvider', entry.uri, entry.range.start)
  const definition = results?.[0]
  if (!definition) return entry
  const uri = definition.targetUri || definition.uri
  const range = definition.targetSelectionRange || definition.targetRange || definition.range
  return { uri, range }
}

// Provider order and offsets can change after an edit. Never reuse an old index.
function matchingEntry(previous, current, entry) {
  if (!current || previous === current || current.stale) return
  const same = (a, b) => a.name === b.name && a.kind === b.kind && a.uri.toString() === b.uri.toString()
  if (!same(previous.entries[0], current.entries[0])) return
  // Refresh rebuilds only the first level. A nested call may have a different caller.
  if (entry.index && entry.parent !== 0) return
  const matches = current.entries.filter(item => item.side === entry.side && same(item, entry))
  if (matches.length === 1) return matches[0]
}

function supported(uri) {
  return ['file', 'vscode-remote', 'untitled'].includes(uri.scheme)
}

module.exports = { node, functions, graph, adjacent, destination, matchingEntry, supported, links, literalSites }
