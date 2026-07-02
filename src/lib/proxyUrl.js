/** 把 video*.gaotu.cn 的视频 URL 改写成同源路径（配合 vite dev proxy）。
 *  非该域名 / 空值原样返回。仅用于 dev 抽帧避免 canvas 跨域污染。 */
export function proxyUrl(url) {
  if (!url) return url
  // 兼容测试环境
  if (url.includes('video-theta.gaotu.cn')) {
    return url.replace(/^https?:\/\/video-theta\.gaotu\.cn/, '/gaotu-theta')
  }
  // 兼容正式环境
  return url.replace(/^https?:\/\/video\.gaotu\.cn/, '/gaotu')
}
