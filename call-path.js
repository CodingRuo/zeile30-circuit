const { workspace, window } = require('vscode')
const { adjacent } = require('./graph')

const isTest = uri => /\.(test|spec)\.[cm]?[jt]sx?$/.test(uri.path)

// Show one chain up to the first fork. Larger graphs stay in Circuit's full view.
async function callPath(snapshot, active) {
  const { entries } = snapshot
  const chain = [entries[0]]
  let parents = entries.filter(entry => entry.side === -1 && entry.parent === 0)
  while (active()) {
    const callers = parents.filter(item => workspace.getWorkspaceFolder(item.uri) && !isTest(item.uri) &&
      !chain.some(node => node.uri.toString() === item.uri.toString() && node.scope.isEqual(item.scope)))
    if (!callers.length) break
    if (callers.length > 1 || chain.length === 3) return { chain, fork: callers.slice(0, 3) }
    const next = callers[0]
    chain.push(next)
    parents = next.item ? await adjacent(next.item, true) : []
  }
  return { chain, fork: [] }
}

function describePath({ chain, fork }) {
  const items = [...chain, ...fork]
  return {
    split: chain.length,
    nodes: items.map(({ name, file, line }) => ({ name, title: file + ' · ' + line }))
  }
}

function openPath(path, index) {
  if (!path || !Number.isInteger(index)) return
  const target = [...path.chain, ...path.fork][index]
  if (target) return window.showTextDocument(target.uri, { selection: target.range, preview: false })
}

module.exports = { callPath, describePath, openPath, isTest }
