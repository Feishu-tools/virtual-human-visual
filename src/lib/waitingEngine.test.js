import { describe, it, expect } from 'vitest'
import { createWaitingMachine, advance } from './waitingEngine.js'

describe('waitingEngine', () => {
  it('starts at intro segment 0->t1', () => {
    const s = createWaitingMachine({ t1: 1, t2: 5 })
    expect(s.phase).toBe('intro')
    expect(s.segment).toEqual({ from: 0, to: 1 })
  })

  it('intro -> loop forward B (t1->t2)', () => {
    const s = createWaitingMachine({ t1: 1, t2: 5 })
    const n = advance(s, { exitRequested: false })
    expect(n.phase).toBe('loop')
    expect(n.segment).toEqual({ from: 1, to: 5 })
  })

  it('loop ping-pongs B <-> -B', () => {
    let s = createWaitingMachine({ t1: 1, t2: 5 })
    s = advance(s, { exitRequested: false }) // intro -> loop (1->5)
    s = advance(s, { exitRequested: false }) // 5 -> 1
    expect(s.segment).toEqual({ from: 5, to: 1 })
    s = advance(s, { exitRequested: false }) // 1 -> 5
    expect(s.segment).toEqual({ from: 1, to: 5 })
  })

  it('exit during loop -> ending reverses current pos to 0', () => {
    let s = createWaitingMachine({ t1: 1, t2: 5 })
    s = advance(s, { exitRequested: false }) // loop 1->5 (pos ends at 5)
    s = advance(s, { exitRequested: true })
    expect(s.phase).toBe('ending')
    expect(s.segment).toEqual({ from: 5, to: 0 })
  })

  it('ending -> done', () => {
    let s = createWaitingMachine({ t1: 1, t2: 5 })
    s = advance(s, { exitRequested: false })
    s = advance(s, { exitRequested: true }) // ending 5->0
    s = advance(s, {})
    expect(s.phase).toBe('done')
    expect(s.segment).toBeNull()
  })

  it('done stays done', () => {
    const done = { phase: 'done', segment: null, t1: 1, t2: 5 }
    expect(advance(done, {})).toEqual(done)
  })
})
