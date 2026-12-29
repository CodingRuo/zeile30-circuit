{
  const area = document.getElementById('test-choice')
  const run = document.getElementById('check-focus')
  const pick = document.getElementById('choose-test')
  const evidence = document.getElementById('evidence')
  const path = document.getElementById('call-path')
  const toggle = document.getElementById('path-mode')
  const post = message => vscode.postMessage({ ...message, type: 'fileTests' })
  let full = false
  let rendered

  function setMode() {
    path.hidden = full || toggle.hidden
    document.getElementById('canvas').hidden = !path.hidden
    toggle.textContent = full ? 'Aufrufspur' : 'Alle Knoten'
  }
  toggle.onclick = () => { full = !full; setMode() }

  function showPath(candidate) {
    const trace = candidate?.path
    toggle.hidden = !trace || trace.nodes.length < 2
    setMode()
    if (toggle.hidden || rendered === candidate.id) return
    rendered = candidate.id
    function node(index) {
      const item = trace.nodes[index]
      const button = document.createElement('button')
      button.textContent = item.name + '()'
      button.title = item.title
      button.className = index ? 'parent' : 'target'
      button.onclick = () => post({ action: 'openPath', id: candidate.id, index })
      return button
    }
    const group = document.createElement('div')
    group.className = 'fork'
    let index = trace.split - 1
    for (let i = trace.split; i < trace.nodes.length; i++) group.append(node(i))
    if (!group.childElementCount) group.append(node(index--))
    path.replaceChildren(group, node(index--))
    if (index >= 0) {
      const turns = document.createElement('div')
      turns.className = 'turn'
      turns.append(node(index--))
      if (index >= 0) turns.append(node(index))
      path.append(turns)
    }
  }

  window.addEventListener('message', ({ data }) => {
    if (data.type !== 'fileTests') return
    const { candidate, view } = data
    if (sidebar) showPath(candidate)
    area.hidden = !candidate || Boolean(view?.started)
    if (candidate) {
      const sameFocus = candidate.path && candidate.name === view?.name
      run.hidden = !candidate.test || Boolean(sameFocus)
      run.textContent = candidate.test ? '▶ ' + candidate.test.split('/').pop() : ''
      run.title = 'Testdatei ausführen · ' + candidate.test
      evidence.textContent = sameFocus ? 'Aufrufspur' : candidate.test ? candidate.evidence : 'Keine eindeutige Testdatei'
      evidence.hidden = !toggle.hidden
      pick.textContent = candidate.test ? 'Andere …' : 'Test wählen …'
      run.onclick = () => post({ action: 'checkFocus', id: candidate.id })
      pick.onclick = () => post({ action: 'chooseTest', id: candidate.id })
    }
    showFileTests(view, post)
  })
}
