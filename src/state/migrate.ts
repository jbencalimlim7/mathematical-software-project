import { DEFAULT_SETTINGS, type Scope } from '../engine/evaluate'
import { classify } from '../graph/model'
import type { GraphItem, State } from './store'

type Old = Partial<State> & { three?: boolean; opts?: { box?: number } }
/**
 * Sessions saved before the 3D section existed kept one list of graphs and a 2D/3D switch.
 * Expressions that only the 3D view could draw move to the 3D section, with their colours and styles.
 */
export function migrate(p: Old): Partial<State> {
  if (p.items3 || !p.items) return p as Partial<State>
  const { three, ...rest } = p, scope: Scope = { vars: p.vars ?? {}, fns: p.fns ?? {}, settings: { ...DEFAULT_SETTINGS, ...p.settings } }, sliders = Object.fromEntries(Object.entries(p.sliders ?? {}).map(([k, v]) => [k, v.value]))
  const up = (i: GraphItem) => { try { const q = classify(i.src, scope, sliders, !!three); return q.three && (three || q.kind !== 'surface') } catch { return false } }
  const items3 = p.items.filter(up), b = p.opts?.box
  return { ...rest, items: p.items.filter(i => !items3.includes(i)), items3, ...(three && p.workspace === 'graph' ? { workspace: 'graph3d' as const } : {}), ...(b && p.opts ? { opts: { ...p.opts, range3: [-b, b, -b, b, -b, b] } as State['opts'] } : {}) }
}
