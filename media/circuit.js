const vscode = acquireVsCodeApi()
const byId = id => document.getElementById(id)
const sidebar = document.body.classList.contains('sidebar')
const select = document.querySelector('select')
const canvas = byId('canvas')
const world = byId('world')
const nodes = byId('nodes')
const wires = byId('wires')
const map = byId('map')
const kinds = { catalog: 'Katalog', usage: 'Verwendung', caller: 'Aufrufer', function: 'Aufruf', import: 'Import', file: 'Modul', http: 'HTTP' }
const changes = { new: 'Neu', modified: 'Geändert', file: 'Datei geändert', conflict: 'Konflikt' }
const width = 204, height = 80
const positions = new Map()
let id, entries = [], marks = {}, showGit = true
let scale = 1, x = 0, y = 0, autoFit = true, drag
const minimumScale = .01
let bounds, viewport, dragFrame
const send = (action, index) => vscode.postMessage({ action, id, index })

function element(tag, text, className) {
  const item = document.createElement(tag)
  if (text) item.textContent = text
  if (className) item.className = className
  return item
}

function svg(tag, attributes) {
  const item = document.createElementNS(wires.namespaceURI, tag)
  for (const [key, value] of Object.entries(attributes)) item.setAttribute(key, value)
  return item
}

const symbols = {
  module: 'M2 2.5H14V13.5H2ZM2 6H14M5 9H8',
  component: 'M8 1.3 14 4.6V11.4L8 14.7 2 11.4V4.6ZM2.2 4.7 8 8 13.8 4.7M8 8V14.2',
  call: 'M3 13.8Q6 15 6.8 11L8.7 4.4Q9.4 1.3 12.7 2.3M4 7H11M10.3 10.3 13.7 13.7M13.7 10.3 10.3 13.7',
  http: 'M1.8 5H13.8L10.5 1.7M14.2 11H2.2L5.5 14.3',
  catalog: 'M2.4 2.4H12Q14 2.4 14 4.4V10Q14 11.6 12.3 11.6H7L3.5 14V11.6Q1.5 11.6 1.5 9.6V4Q1.5 2.4 2.4 2.4ZM4.5 5.5H11M4.5 8.4H8.6'
}
function nodeIcon(entry) {
  let type = 'module'
  if (entry.kind === 'http') type = 'http'
  else if (['translation', 'catalog', 'usage'].includes(entry.kind)) type = 'catalog'
  else if (['function', 'caller'].includes(entry.kind)) type = 'call'
  else if (/\.(vue|svelte|jsx|tsx|component\.ts)$/i.test(entry.kind === 'import' ? entry.name : entry.file)) type = 'component'
  const icon = svg('svg', { viewBox: '0 0 16 16', class: type, 'aria-hidden': true })
  icon.append(svg('path', { d: symbols[type] }))
  return icon
}

function card(entry) {
  const box = element('div', '', 'node ' + entry.kind + (entry.index ? '' : ' focus'))
  box.dataset.index = entry.index
  const jump = element('button', '', 'jump')
  const meta = element('small', entry.index ? kinds[entry.kind] : 'Fokus')
  const location = entry.file + ' · ' + entry.line
  const title = element('strong', entry.name)
  title.prepend(nodeIcon(entry))
  jump.append(meta, title, element('span', location))
  jump.title = entry.name + ' · ' + location
  jump.onclick = () => send('open', entry.index)
  box.append(jump)
  if (entry.expandable) {
    const more = element('button', entry.expanded ? '−' : '+', 'expand')
    more.title = (entry.expanded ? 'Einklappen · ' : 'Erweitern · ') + entry.name
    more.setAttribute('aria-label', more.title)
    more.setAttribute('aria-expanded', Boolean(entry.expanded))
    more.onclick = () => send('expand', entry.index)
    box.append(more)
  }
  entry.box = box
  entry.badges = element('div', '', 'badges')
  box.append(entry.badges)
  nodes.append(box)
}

function markNodes() {
  for (const entry of entries) {
    if (!entry) continue
    entry.badPath = false
    const { change, errors } = marks[entry.index] || {}
    entry.badges.replaceChildren()
    if (showGit && change) entry.badges.append(element('b', changes[change], change))
    if (errors) entry.badges.append(element('b', errors + ' Fehler', 'error'))
    entry.color = errors ? 'error' : showGit && change || ''
    entry.box.dataset.mark = entry.color
    if (errors || (showGit && change === 'conflict')) {
      let node = entry
      while (node) {
        node.badPath = true
        node = entries[node.parent]
      }
    }
  }
  if (sidebar) return
  for (const entry of entries) {
    if (!entry) continue
    entry.group?.classList.toggle('fault', entry.badPath)
    entry.mini.setAttribute('class', entry.color || (entry.index ? '' : 'focus'))
  }
}

function layout(data) {
  if (dragFrame !== undefined) cancelAnimationFrame(dragFrame)
  dragFrame = undefined
  drag = undefined
  const previous = data.id === id ? document.activeElement?.closest('.node')?.dataset.index : undefined
  if (data.id !== id) {
    id = data.id
    marks = {}
    positions.clear()
    autoFit = true
    canvas.scrollTop = 0
  }
  select.replaceChildren(new Option(data.translation ? 'Language Radar' : 'Dateiübersicht'))
  for (const name of data.choices) select.add(new Option(name))
  select.selectedIndex = data.selected + 1
  select.disabled = data.translation
  byId('file').textContent = data.file
  byId('file').title = data.file
  nodes.replaceChildren()
  entries = []
  for (const entry of data.nodes) {
    const parent = entries[entry.parent]
    if (entry.index && (!parent || (parent.index && !parent.expanded))) continue
    entry.children = []
    entries[entry.index] = entry
    if (parent) parent.children.push(entry)
  }
  const visible = entries.filter(Boolean)
  const root = entries[0]
  card(root)
  const groups = data.translation ? ['Kataloge', 'Verwendungen'] : data.selected < 0 ? ['Importe', 'HTTP'] : ['Aufrufer', 'Aufrufe']
  for (const side of [-1, 1]) {
    const children = root.children.filter(child => child.side === side)
    if (sidebar) nodes.append(element('h2', groups[side < 0 ? 0 : 1] + ' · ' + children.length))
    let row = 0
    function place(entry, depth) {
      card(entry)
      if (sidebar) entry.box.style.marginLeft = Math.min(depth, 5) * 12 + 'px'
      const start = row
      for (const child of entry.children) place(child, depth + 1)
      if (!entry.children.length) row++
      entry.y = (start + row - 1) * 48
      entry.x = side * depth * 276
    }
    for (const child of children) place(child, 1)
    for (const entry of visible) if (entry.side === side) entry.y -= (row - 1) * 48
  }
  root.x = root.y = 0
  for (const entry of visible) {
    Object.assign(entry, positions.get(entry.index))
    if (!sidebar) position(entry)
    if (String(entry.index) === previous) entry.box.querySelector('.expand')?.focus({ preventScroll: true })
  }
  byId('status').textContent = data.note || (visible.length === 1 ? 'Keine Verbindungen gefunden.' :
    (visible.length - 1) + ' Verbindungen' + (sidebar ? '' : '  ·  Klicken öffnet den Code · Ziehen verschiebt Knoten'))
  if (!sidebar) connect()
  markNodes()
  if (!sidebar && autoFit) fit()
}

function position(entry) {
  entry.box.style.transform = `translate(${entry.x}px,${entry.y}px)`
}

function wirePath(entry) {
  const parent = entries[entry.parent]
  const [a, b] = entry.side < 0 ? [entry, parent] : [parent, entry]
  const start = a.x + width, end = b.x
  const from = a.y + height / 2, to = b.y + height / 2
  const mid = (start + end) / 2
  const corner = Math.min(10, Math.abs(to - from) / 2, Math.abs(end - start) / 2)
  const dy = Math.sign(to - from) * corner
  return end >= start ?
    `M${start} ${from} H${mid-corner} l${corner} ${dy} V${to-dy} l${corner} ${dy} H${end}` :
    `M${start} ${from} C${start+100} ${from} ${end-100} ${to} ${end} ${to}`
}

function measure() {
  let minX = 0, maxX = width, minY = 0, maxY = height
  for (const entry of entries) {
    if (!entry) continue
    minX = Math.min(minX, entry.x)
    maxX = Math.max(maxX, entry.x + width)
    minY = Math.min(minY, entry.y)
    maxY = Math.max(maxY, entry.y + height)
  }
  bounds = { minX, minY, w: maxX - minX, h: maxY - minY }
  map.setAttribute('viewBox', `${minX-40} ${minY-40} ${bounds.w+80} ${bounds.h+80}`)
}

function moveNode(entry) {
  position(entry)
  entry.mini.setAttribute('x', entry.x)
  entry.mini.setAttribute('y', entry.y)
  for (const end of [entry, ...entry.children]) {
    if (!end.paths) continue
    const path = wirePath(end)
    for (const segment of end.paths) segment.setAttribute('d', path)
  }
  measure()
}

function connect() {
  wires.replaceChildren()
  map.replaceChildren()
  measure()
  for (const entry of entries) {
    if (!entry?.index) continue
    const d = wirePath(entry)
    const group = svg('g', { 'data-index': entry.index })
    const hit = svg('path', { d, class: 'hit' })
    const hint = svg('title', {})
    hint.textContent = (entry.kind === 'import' ? 'Zur Importstelle · ' : 'Zur Aufrufstelle · ') + entry.name
    hit.append(hint)
    hit.onclick = () => send('wire', entry.index)
    const trail = svg('path', { d, pathLength: 100, class: 'trail' })
    trail.style.animationDelay = -(entry.index % 7) * .46 + 's'
    const line = svg('path', { d })
    const small = svg('path', { d })
    entry.group = group
    entry.paths = [line, trail, hit, small]
    group.append(line, trail, hit)
    wires.append(group)
    map.append(small)
  }
  for (const entry of entries) {
    if (!entry) continue
    entry.mini = svg('rect', { x: entry.x, y: entry.y, width, height, rx: 12 })
    map.append(entry.mini)
  }
  viewport = svg('rect', { id: 'viewport' })
  map.append(viewport)
  transform()
}

function transform() {
  world.style.transform = `translate(${x}px,${y}px) scale(${scale})`
  byId('scale').textContent = Math.round(scale * 100) + '%'
  if (!viewport) return
  viewport.setAttribute('x', -x / scale)
  viewport.setAttribute('y', -y / scale)
  viewport.setAttribute('width', canvas.clientWidth / scale)
  viewport.setAttribute('height', canvas.clientHeight / scale)
}

function fit(all = false) {
  if (!bounds) return
  autoFit = true
  scale = Math.max(all ? minimumScale : .64, Math.min(1.15, (canvas.clientWidth - 52) / bounds.w, (canvas.clientHeight - 80) / bounds.h))
  x = (canvas.clientWidth - bounds.w * scale) / 2 - bounds.minX * scale
  y = (canvas.clientHeight - bounds.h * scale) / 2 - bounds.minY * scale - 12
  transform()
}

function zoom(next, cx = canvas.clientWidth / 2, cy = canvas.clientHeight / 2) {
  autoFit = false
  next = Math.max(minimumScale, Math.min(2.5, next))
  x = cx - (cx - x) * next / scale
  y = cy - (cy - y) * next / scale
  scale = next
  transform()
}

if (!sidebar) {
  byId('fit').onclick = () => fit(true)
  byId('plus').onclick = () => zoom(scale * 1.2)
  byId('minus').onclick = () => zoom(scale / 1.2)
  byId('scale').onclick = () => zoom(1)
  map.onclick = event => {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(map.getScreenCTM().inverse())
    autoFit = false
    x = canvas.clientWidth / 2 - point.x * scale
    y = canvas.clientHeight / 2 - point.y * scale
    transform()
  }
  canvas.onwheel = event => {
    event.preventDefault()
    const area = canvas.getBoundingClientRect()
    zoom(scale * Math.exp(-event.deltaY * .002), event.clientX - area.left, event.clientY - area.top)
  }
  canvas.onpointerdown = event => {
    if (event.button !== 0 || event.target.closest('#map,#tools,.expand')) return
    const entry = entries[event.target.closest('.node')?.dataset.index]
    drag = { startX: event.clientX, startY: event.clientY, entry, x: entry?.x ?? x, y: entry?.y ?? y }
  }
  window.onpointermove = event => {
    if (!drag) return
    const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    drag.moved = true
    canvas.setPointerCapture(event.pointerId)
    if (drag.entry) {
      const entry = drag.entry
      entry.x = drag.x + dx / scale
      entry.y = drag.y + dy / scale
      positions.set(entry.index, { x: entry.x, y: entry.y })
      if (dragFrame === undefined) {
        dragFrame = requestAnimationFrame(() => {
          dragFrame = undefined
          moveNode(entry)
        })
      }
    } else {
      autoFit = false
      x = drag.x + dx
      y = drag.y + dy
      transform()
    }
  }
  window.onpointerup = window.onpointercancel = () => {
    if (dragFrame !== undefined) {
      cancelAnimationFrame(dragFrame)
      dragFrame = undefined
      moveNode(drag.entry)
    }
    drag = undefined
  }
  new ResizeObserver(() => autoFit ? fit() : transform()).observe(canvas)
}

select.onchange = () => send('choose', select.selectedIndex - 1)
for (const action of ['refresh', 'switch', 'git', 'follow', 'impact']) byId(action).onclick = () => send(action)
byId('pause').onclick = () => {
  const paused = canvas.classList.toggle('paused')
  const button = byId('pause')
  button.title = paused ? 'Animation fortsetzen' : 'Animation pausieren'
  button.setAttribute('aria-label', button.title)
  button.setAttribute('aria-pressed', paused)
  button.textContent = paused ? '▶' : 'Ⅱ'
}
window.addEventListener('message', ({ data }) => {
  if ('follow' in data) {
    byId('follow').setAttribute('aria-pressed', data.follow)
    byId('follow').title = data.follow ? 'Cursor folgen · Zum Fixieren klicken' : 'Fokus fixiert · Zum Folgen klicken'
  }
  if ('showGit' in data) {
    showGit = data.showGit
    byId('git').setAttribute('aria-pressed', showGit)
    document.body.classList.toggle('no-git', !showGit)
  }
  if (data.nodes) {
    byId('impact').hidden = !data.canInspect
    layout(data)
  }
  else if (data.marks && data.id === id) {
    marks = data.marks
    byId('branch').textContent = data.branch
    markNodes()
  } else if (data.note) byId('status').textContent = data.note
})
send('ready')
