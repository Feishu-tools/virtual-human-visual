import { describe, it, expect } from 'vitest'
import { proxyUrl } from './proxyUrl.js'

describe('proxyUrl', () => {
  it('rewrites video.gaotu.cn https url to /gaotu path', () => {
    expect(proxyUrl('https://video.gaotu.cn/dev/full-test/147/node-3.mp4'))
      .toBe('/gaotu/dev/full-test/147/node-3.mp4')
  })
  it('rewrites http (not only https)', () => {
    expect(proxyUrl('http://video.gaotu.cn/a/b.mp4')).toBe('/gaotu/a/b.mp4')
  })
  it('leaves other hosts untouched', () => {
    expect(proxyUrl('https://example.com/x.mp4')).toBe('https://example.com/x.mp4')
  })
  it('passes through empty/nullish', () => {
    expect(proxyUrl('')).toBe('')
    expect(proxyUrl(null)).toBe(null)
    expect(proxyUrl(undefined)).toBe(undefined)
  })
})
