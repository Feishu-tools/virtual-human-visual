import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    proxy: {
      // 把线上视频同源代理掉，避免 canvas 抽帧跨域污染
      // 兼容测试环境
      '/gaotu-theta': {
        target: 'https://video-theta.gaotu.cn',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/gaotu-theta/, ''),
      },
      // 兼容正式环境
      '/gaotu': {
        target: 'https://video.gaotu.cn',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/gaotu/, ''),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.js'],
  },
})
