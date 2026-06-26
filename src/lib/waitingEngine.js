/** 等待态乒乓纯状态机（提炼自 WaitingSimulatorV3 的相位逻辑）。
 *  段：A=0->t1，B=t1->t2。phase: intro | loop | ending | done。
 *  advance(state, {exitRequested}) 返回「当前段播完后」的下一状态。 */

export function createWaitingMachine({ t1, t2 }) {
  return { phase: 'intro', segment: { from: 0, to: t1 }, t1, t2 }
}

export function advance(state, { exitRequested = false } = {}) {
  const { phase, segment, t1, t2 } = state

  if (phase === 'done') return state

  if (phase === 'intro') {
    return { ...state, phase: 'loop', segment: { from: t1, to: t2 } }
  }

  if (phase === 'loop') {
    if (exitRequested) {
      return { ...state, phase: 'ending', segment: { from: segment.to, to: 0 } }
    }
    const next = segment.to === t2 ? { from: t2, to: t1 } : { from: t1, to: t2 }
    return { ...state, phase: 'loop', segment: next }
  }

  // ending -> done
  return { ...state, phase: 'done', segment: null }
}
