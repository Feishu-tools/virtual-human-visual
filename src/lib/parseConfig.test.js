import { describe, it, expect } from 'vitest'
import { parseConfig } from './parseConfig.js'

const full = {
  node_video_url: 'https://video.gaotu.cn/dev/full-test/147/node-3.mp4',
  node_time_ms: 376360,
  bbox: { x: 74.375, y: 1.204, w: 24.427, h: 25.926 },
  题干: {
    引导语: '剩下的BCD你来试试',
    题目: '下面图形是数轴的是（）.',
    选项反馈: { A: 'A错', B: 'B错', C: 'C错', D: '答对啦' },
    等待轮次: 1,
    等待话术: '数轴要有原点',
  },
  各个阶段的输出playload: {
    preprocess: { status: 'success' },
    等待态: { status: 'success', result: { asset_url: 'https://video.gaotu.cn/i.mp4', duration_ms: 12000 } },
    guidance: { vid2vid: { status: 'success', result: { asset_url: 'https://video.gaotu.cn/g.mp4' } } },
    waiting: { vid2vid: { status: 'success', result: { asset_url: 'https://video.gaotu.cn/w.mp4' } } },
    feedback: {
      A: { vid2vid: { status: 'success', result: { asset_url: 'https://video.gaotu.cn/fa.mp4' } } },
      D: { vid2vid: { status: 'success', result: { asset_url: 'https://video.gaotu.cn/fd.mp4' } } },
    },
  },
}

describe('parseConfig', () => {
  it('maps full config', () => {
    const m = parseConfig(full)
    expect(m.nodeVideoUrl).toBe('https://video.gaotu.cn/dev/full-test/147/node-3.mp4')
    expect(m.bbox).toEqual({ x: 74.375, y: 1.204, w: 24.427, h: 25.926 })
    expect(m.nodeMarkMs).toBe(20000)
    expect(m.stages.idle.url).toEqual('https://video.gaotu.cn/i.mp4')
    expect(m.stages.idle.durationMs).toEqual(12000)
    expect(m.stages.guidance.url).toEqual('https://video.gaotu.cn/g.mp4')
    expect(m.stages.waitingPrompt.url).toEqual('https://video.gaotu.cn/w.mp4')
    expect(Object.keys(m.stages.feedback)).toEqual(['A', 'D'])
    expect(m.stages.feedback.A).toEqual(expect.objectContaining({ url: 'https://video.gaotu.cn/fa.mp4', text: 'A错' }))
    expect(m.stages.feedback.D.text).toBe('答对啦')
  })

  it('clamps nodeMark when node before 20s', () => {
    expect(parseConfig({ ...full, node_time_ms: 8000 }).nodeMarkMs).toBe(8000)
  })

  it('handles sparse config: null guidance/waiting, partial feedback', () => {
    const sparse = {
      node_video_url: 'https://video.gaotu.cn/n.mp4',
      node_time_ms: 100000,
      bbox: { x: 1, y: 2, w: 3, h: 4 },
      题干: { 引导语: null, 题目: null, 选项反馈: { A: '很聪明', B: 'π小', C: '没问题', D: null }, 等待轮次: 0, 等待话术: null },
      各个阶段的输出playload: {
        等待态: { status: 'success', result: { asset_url: 'https://video.gaotu.cn/i.mp4', duration_ms: 12000 } },
        feedback: {
          A: { vid2vid: { status: 'success', result: { asset_url: 'https://video.gaotu.cn/fa.mp4' } } },
          B: { vid2vid: { status: 'success', result: { asset_url: 'https://video.gaotu.cn/fb.mp4' } } },
          C: { vid2vid: { status: 'success', result: { asset_url: 'https://video.gaotu.cn/fc.mp4' } } },
        },
      },
    }
    const m = parseConfig(sparse)
    expect(m.stages.guidance).toBeNull()
    expect(m.stages.waitingPrompt).toBeNull()
    expect(Object.keys(m.stages.feedback)).toEqual(['A', 'B', 'C'])
    expect(m.warnings).toContain('缺少引导语片段')
  })

  it('drops feedback whose vid2vid failed', () => {
    const m = parseConfig({
      ...full,
      各个阶段的输出playload: {
        ...full.各个阶段的输出playload,
        feedback: {
          A: { vid2vid: { status: 'failed', result: {} } },
          D: { vid2vid: { status: 'success', result: { asset_url: 'https://video.gaotu.cn/fd.mp4' } } },
        },
      },
    })
    expect(Object.keys(m.stages.feedback)).toEqual(['D'])
  })
})
