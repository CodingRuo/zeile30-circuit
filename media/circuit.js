const vscode = acquireVsCodeApi()
const select = document.querySelector('select')
const statusText = document.getElementById('status')
const canvas = document.getElementById('canvas')
const graph = document.getElementById('graph')
const wires = document.getElementById('wires')
const pause = document.getElementById('pause')
const refresh = document.getElementById('refresh')
const left = document.getElementById('left')
const right = document.getElementById('right')
const center = document.getElementById('center')
const kinds = { caller: 'Aufrufer', function: 'Funktion', import: 'Import', file: 'Modul', http: 'HTTP' }
let id

function nodes(container, entries) {
  container.replaceChildren()
  if (!entries.length) container.textContent = 'Keine Treffer'
  for (const entry of entries) {
    const button = document.createElement('button')
    const kind = document.createElement('small')
    const title = document.createElement('strong')
    const location = document.createElement('span')
    kind.textContent = kinds[entry.kind]
    title.textContent = entry.name
    location.textContent = entry.file + ' · ' + entry.line
    button.title = entry.name + ' · ' + location.textContent
    button.className = entry.kind
    button.append(kind, title, location)
    button.onclick = () => vscode.postMessage({ action: 'open', id, index: entry.index })
    container.append(button)
  }
}

function connect() {
  wires.replaceChildren()
  const focus = center.querySelector('button')
  if (!focus) return
  const area = graph.getBoundingClientRect()
  for (const side of [left, right]) {
    const items = side.querySelectorAll('button')
    items.forEach((item, index) => {
      const first = (side === left ? item : focus).getBoundingClientRect()
      const last = (side === left ? focus : item).getBoundingClientRect()
      const x = first.right - area.left
      const y = first.top + first.height / 2 - area.top
      const end = last.left - area.left
      const target = last.top + last.height / 2 - area.top
      const turn = (x + end) / 2
      const corner = Math.min(9, Math.abs(target - y) / 2)
      const dy = Math.sign(target - y) * corner
      const path = document.createElementNS(wires.namespaceURI, 'path')
      path.setAttribute('d', `M${x} ${y} H${turn-corner} l${corner} ${dy} V${target-dy} l${corner} ${dy} H${end}`)
      path.setAttribute('pathLength', '100')
      wires.append(path)
      const trail = path.cloneNode()
      trail.setAttribute('class', 'trail speed' + (index % 3))
      wires.append(trail)
    })
  }
}

function load(action) {
  select.disabled = true
  refresh.disabled = true
  statusText.textContent = 'Verbindungen werden gelesen …'
  vscode.postMessage({ action, id, index: select.selectedIndex - 1 })
}

select.onchange = () => load('choose')
refresh.onclick = () => load('refresh')
pause.onclick = () => {
  const paused = canvas.classList.toggle('paused')
  pause.setAttribute('aria-pressed', String(paused))
  pause.textContent = paused ? 'Animation fortsetzen' : 'Animation pausieren'
}
window.addEventListener('message', ({ data }) => {
  refresh.disabled = false
  if (data.error) {
    select.disabled = !select.options.length
    statusText.textContent = 'Circuit · ' + data.error
    return
  }
  id = data.id
  select.replaceChildren(new Option('Dateiübersicht'))
  for (const name of data.choices) select.add(new Option(name))
  select.selectedIndex = data.selected + 1
  select.disabled = false
  document.getElementById('file').textContent = data.file
  const headings = document.querySelectorAll('h2')
  headings[0].textContent = (data.selected < 0 ? 'Importe' : 'Aufrufer') + ' · ' + data.left.length
  headings[2].textContent = (data.selected < 0 ? 'HTTP' : 'Aufrufe') + ' · ' + data.right.length
  nodes(left, data.left)
  nodes(center, [data.center])
  nodes(right, data.right)
  const count = data.left.length + data.right.length
  statusText.textContent = data.note || (count
    ? 'Knoten auswählen, um zum Code zu springen.'
    : 'Keine Verbindungen gefunden. Wähle eine andere Funktion oder Datei.')
  connect()
})
new ResizeObserver(connect).observe(graph)
load('ready')
