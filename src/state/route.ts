import { SPACES } from './pages'
import { startNotes } from './notes'
import { type State, useStore, type Workspace } from './store'

/** Each workspace has its own address, such as #cas, so it can be opened in its own window and the Back button works. */
const here = (): Workspace => SPACES.find(s => s.id === location.hash.slice(1))?.id ?? 'home'
const shared = (s: State) => JSON.stringify([s.vars, s.fns, s.mats, s.items, s.items3, s.sliders, s.data, s.figure, s.programs, s.machines, s.graphs])

export function startRouting() {
  void startNotes()
  useStore.setState({ workspace: here() })
  history.replaceState(null, '', `#${here()}`)
  addEventListener('hashchange', () => { if (here() !== useStore.getState().workspace) useStore.setState({ workspace: here() }) })
  useStore.subscribe((s, old) => { if (s.workspace !== old.workspace && here() !== s.workspace) history.pushState(null, '', `#${s.workspace}`) })
  // Two windows share one saved session. When the other one saves, take over its work, so that neither overwrites the other.
  let timer = 0
  window.addEventListener('storage', e => {
    if (e.key !== useStore.persist.getOptions().name || !e.newValue) return
    clearTimeout(timer)
    timer = window.setTimeout(async () => {
      const before = shared(useStore.getState())
      await useStore.persist.rehydrate()
      // Undo steps from before would bring back what the other window has replaced.
      if (shared(useStore.getState()) !== before) useStore.setState({ past: [], future: [] })
    }, 150)
  })
}
