const path = require('node:path')
const { RelativePattern, workspace, window } = require('vscode')
const { isTest } = require('./call-path')
const exclude = '**/{.git,node_modules,dist,coverage,.nuxt,.output}/**'

async function suggested(document, folder) {
  const { name } = path.parse(document.uri.fsPath)
  if (isTest(document.uri)) return document.uri
  if (!/^[\w.-]+$/.test(name)) return
  const pattern = new RelativePattern(folder, '**/' + name + '.{test,spec}.{js,ts,jsx,tsx,cjs,mjs,cts,mts}')
  const files = await workspace.findFiles(pattern, exclude, 2)
  if (files.length === 1) return files[0]
}

async function pick(folder) {
  const pattern = new RelativePattern(folder, '**/*.{test,spec}.{js,ts,jsx,tsx,cjs,mjs,cts,mts}')
  const files = await workspace.findFiles(pattern, exclude, 201)
  const choices = files.slice(0, 200).map(uri => ({ label: workspace.asRelativePath(uri), uri }))
  choices.push({ label: '$(folder-opened) Testdatei auswählen …' })
  const chosen = await window.showQuickPick(choices, { title: 'Pulse · Testdatei auswählen und ausführen' })
  if (!chosen || chosen.uri) return chosen?.uri
  const [uri] = await window.showOpenDialog({ defaultUri: folder.uri, canSelectMany: false, openLabel: 'Testdatei ausführen' }) || []
  if (!uri) return
  if (!isTest(uri) || workspace.getWorkspaceFolder(uri) !== folder) {
    window.showWarningMessage('Wähle eine .test- oder .spec-Datei im selben Arbeitsordner.')
    return
  }
  return uri
}

module.exports = { suggested, pick }
