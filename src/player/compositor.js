/** Canvas 合成 + 播放驱动。
 *  - bboxToRect：百分比 bbox → 像素矩形（纯函数，单测覆盖）
 *  - drawFull / drawComposite：画图助手
 *  - playVideoToCanvas：正向 <video> 驱动 canvas（带音频），rAF 每帧重绘
 *  - playFrameSegment：等待态用，按帧数组在 [fromIdx,toIdx] 间正/反放，支持变速
 *  两个驱动都返回 controller：{ cancel, pause, resume, seek, seekable }，
 *  并通过 onTick(curSec, durSec) 每帧回报进度（供进度条/控制条用）。
 *  DOM 部分靠手动验收；这里只对 bboxToRect 写单测。 */

const TARGET_FPS = 30

export function bboxToRect(bbox, canvasW, canvasH) {
  return {
    dx: Math.round((bbox.x / 100) * canvasW),
    dy: Math.round((bbox.y / 100) * canvasH) - 1,
    dw: Math.round((bbox.w / 100) * canvasW),
    dh: Math.round((bbox.h / 100) * canvasH),
  }
}

/** 画整帧底图（ImageBitmap / video / canvas 均可作 source）。 */
export function drawFull(canvas, source) {
  const ctx = canvas.getContext('2d')
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
}

/** 先画冻结底帧，再把片段 source 画进 bbox 矩形。 */
export function drawComposite(canvas, baseSource, segSource, bbox) {
  const ctx = canvas.getContext('2d')
  if (baseSource) ctx.drawImage(baseSource, 0, 0, canvas.width, canvas.height)
  if (segSource && bbox) {
    const { dx, dy, dw, dh } = bboxToRect(bbox, canvas.width, canvas.height)
    ctx.drawImage(segSource, dx, dy, dw, dh)
  }
}

/** 正向播放一个 <video> 到 canvas（带音频）。
 *  drawMode: 'full' 整帧 | {bbox, baseSource} 合成进 bbox。
 *  opts: { onTick(cur,dur), startSec, stopAtSec }。
 *    - startSec：起播秒（默认从当前 currentTime，即新加载片段的 0）
 *    - stopAtSec：播到该秒即视为结束（节点 intro 用），进度上界也取它
 *  返回 controller：{ cancel, pause, resume, seek, seekable:true }；播完/到 stopAtSec 触发 onEnded。 */
export function playVideoToCanvas(videoEl, canvas, drawMode, onEnded, opts = {}) {
  const { onTick, startSec = null, stopAtSec = null } = opts
  let raf = 0
  let stopped = false

  const finish = () => {
    if (stopped) return
    stopped = true
    cancelAnimationFrame(raf)
    videoEl.pause()
    videoEl.removeEventListener('ended', handleEnded)
    onEnded?.()
  }
  function handleEnded() { finish() }

  const render = () => {
    if (stopped) return
    if (drawMode === 'full') {
      drawFull(canvas, videoEl)
    } else {
      drawComposite(canvas, drawMode.baseSource, videoEl, drawMode.bbox)
    }
    const dur = stopAtSec != null ? stopAtSec : (videoEl.duration || 0)
    onTick?.(videoEl.currentTime, dur)
    if (stopAtSec != null && videoEl.currentTime >= stopAtSec) {
      finish()
      return
    }
    raf = requestAnimationFrame(render)
  }

  videoEl.addEventListener('ended', handleEnded)
  videoEl.currentTime = startSec != null ? startSec : 0
  videoEl.play().then(() => { raf = requestAnimationFrame(render) }).catch(() => {})

  return {
    cancel: () => {
      stopped = true
      cancelAnimationFrame(raf)
      videoEl.removeEventListener('ended', handleEnded)
      videoEl.pause()
    },
    pause: () => videoEl.pause(),
    resume: () => videoEl.play().catch(() => {}),
    seek: (sec) => { videoEl.currentTime = sec },
    seekable: true,
  }
}

/** 等待态：在帧数组里按 [fromSec,toSec] 正/反放，画进 bbox（合成冻结底帧）。
 *  getSpeed(t秒) 返回倍速；onTick(absSec, spanSec) 回报「在整段等待态里的绝对位置」
 *  （反放时 absSec 减小 → 进度条往回走）；spanSec 默认取 toSec（无则不影响）。
 *  播到端点触发 onComplete。返回 controller：{ cancel, pause, resume, seekable:false }。 */
export function playFrameSegment({ canvas, frames, baseSource, bbox, fromSec, toSec, getSpeed, onComplete, onTick, spanSec }) {
  const frameInterval = 1 / TARGET_FPS
  const timeToFrame = (t) => Math.round(t * TARGET_FPS)
  const fromFrame = timeToFrame(fromSec)
  const toFrame = timeToFrame(toSec)
  const span = spanSec ?? Math.max(fromSec, toSec)
  const direction = toFrame >= fromFrame ? 1 : -1
  let current = fromFrame
  let last = null
  let acc = 0
  let raf = 0
  let stopped = false
  let paused = false
  let running = false

  const draw = (idx) => {
    const i = Math.max(0, Math.min(idx, frames.length - 1))
    drawComposite(canvas, baseSource, frames[i], bbox)
  }

  const step = (ts) => {
    running = false
    if (stopped || paused) return
    if (last === null) last = ts
    const dt = (ts - last) / 1000
    last = ts
    const spd = getSpeed ? getSpeed(current * frameInterval) : 1
    acc += Math.min(dt, 0.1) * spd
    while (acc >= frameInterval) {
      acc -= frameInterval
      current += direction
      if ((direction > 0 && current >= toFrame) || (direction < 0 && current <= toFrame)) {
        current = toFrame
        draw(current)
        onTick?.(toSec, span)
        stopped = true
        onComplete?.()
        return
      }
    }
    draw(current)
    onTick?.(current * frameInterval, span)
    running = true
    raf = requestAnimationFrame(step)
  }

  const startLoop = () => {
    if (running || stopped || paused) return
    last = null
    running = true
    raf = requestAnimationFrame(step)
  }

  draw(current)
  onTick?.(fromSec, span)
  startLoop()

  return {
    cancel: () => { stopped = true; running = false; cancelAnimationFrame(raf) },
    pause: () => { paused = true },
    resume: () => { if (!stopped) { paused = false; startLoop() } },
    seekable: false,
  }
}
