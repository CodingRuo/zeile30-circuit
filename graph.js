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

function node(name, uri, range, kind) {
  return { name, uri, range, kind, file: basename(uri.path), line: range.start.line + 1 }
}

function links(document, range) {
  const imports = []
  const endpoints = []
  if (!['javascript', 'typescript', 'javascriptreact', 'typescriptreact', 'vue', 'svelte', 'astro'].includes(document.languageId)) {
    return { imports, endpoints }
  }
  const text = document.getText(range)
  const offset = range ? document.offsetAt(range.start) : 0
  // Only inspect literal arguments. Skip comments and strings containing example code.
  const literals = /\/\/[^\n\r]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g
  for (const match of text.matchAll(literals)) {
    if (match[0].startsWith('/')) continue
    const arg = match[0].slice(1, -1)
    if (!arg || arg.includes('${')) continue
    const before = text.slice(Math.max(0, match.index - 160), match.index)
    const source = /\b(?:from|import|(?:require|import)\s*\()\s*$/.test(before)
    const api = before.match(/\b(fetch|useFetch|axios\.(?:get|put|post|patch|delete))\s*(?:<[^<>]*>)?\s*\(\s*$/)
    if (!source && !api) continue
    const start = offset + match.index + 1
    const location = new Range(document.positionAt(start), document.positionAt(start + arg.length))
    if (source) {
      imports.push(node(arg, document.uri, location, 'import'))
    } else {
      const label = arg.split(/[?#]/)[0].replace(/^(https?:\/\/)[^/]*@/i, '$1')
      endpoints.push(node(label || api[1], document.uri, location, 'http'))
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

  const center = node(symbol.name, uri, symbol.selectionRange, 'function')
  const { endpoints } = links(document, symbol.range)
  const items = await commands.executeCommand('vscode.prepareCallHierarchy', uri, symbol.selectionRange.start)
  if (!items?.length) {
    return { center, left: [], right: endpoints, note: 'Der Sprachdienst meldet für diese Funktion keine Aufrufhierarchie.' }
  }
  const incoming = await commands.executeCommand('vscode.provideIncomingCalls', items[0])
  const outgoing = await commands.executeCommand('vscode.provideOutgoingCalls', items[0])
  const left = (incoming || []).map(({ from, fromRanges }) =>
    node(from.name, from.uri, fromRanges[0] || from.selectionRange, 'caller'))
  const right = (outgoing || []).map(({ to }) => node(to.name, to.uri, to.selectionRange, 'function'))
  return { center, left, right: [...right, ...endpoints] }
}

module.exports = { functions, graph }
