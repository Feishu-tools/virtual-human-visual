import { describe, it, expect } from 'vitest'
import { bboxToRect } from './compositor.js'

describe('bboxToRect', () => {
  it('converts percent bbox to pixel rect', () => {
    const r = bboxToRect({ x: 50, y: 10, w: 25, h: 20 }, 1920, 1080)
    expect(r).toEqual({ dx: 960, dy: 107, dw: 480, dh: 216 })
  })
  it('handles full-frame bbox', () => {
    expect(bboxToRect({ x: 0, y: 0, w: 100, h: 100 }, 800, 600))
      .toEqual({ dx: 0, dy: -1, dw: 800, dh: 600 })
  })
})
