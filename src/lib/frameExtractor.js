/** 把一个（已通过 proxyUrl 同源化的）视频 URL 抽成 ImageBitmap[]，30fps。
 *  跨域未代理的视频会在 createImageBitmap 处抛 SecurityError（canvas 被污染）。
 *  onProgress(0..100) 可选。返回 { frames, width, height }。 */
const TARGET_FPS = 30
const FRAME_INTERVAL = 1 / TARGET_FPS

export async function extractFrames(url, onProgress) {
  const video = document.createElement('video')
  video.crossOrigin = 'anonymous'
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url

  await new Promise((resolve, reject) => {
    video.addEventListener('loadedmetadata', resolve, { once: true })
    video.addEventListener('error', () => reject(new Error('视频加载失败: ' + url)), { once: true })
  })

  const offscreen = document.createElement('canvas')
  offscreen.width = video.videoWidth
  offscreen.height = video.videoHeight
  const ctx = offscreen.getContext('2d')

  const total = Math.ceil(video.duration * TARGET_FPS)
  const frames = []
  for (let i = 0; i <= total; i++) {
    const t = Math.min(i * FRAME_INTERVAL, video.duration)
    video.currentTime = t
    await new Promise((resolve) => {
      const onSeeked = () => { video.removeEventListener('seeked', onSeeked); resolve() }
      video.addEventListener('seeked', onSeeked)
      setTimeout(resolve, 300) // 兜底，避免个别帧 seek 不触发
    })
    ctx.drawImage(video, 0, 0)
    frames.push(await createImageBitmap(offscreen)) // 跨域污染会在此抛错
    onProgress?.(Math.round(((i + 1) / (total + 1)) * 100))
  }
  return { frames, width: video.videoWidth, height: video.videoHeight }
}
