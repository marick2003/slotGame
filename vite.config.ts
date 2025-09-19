import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  css: {
      preprocessorOptions: {
        scss: {
          api: 'modern-compiler' // or "modern"
        }
      }
  },
   base: './',
    server: {
    // 原本設定
    host: true, // 或 '0.0.0.0'，讓外部可訪問

    // 新增允許的 host
    allowedHosts: [
      '0.tcp.ap.ngrok.io',  // 你的 ngrok host
    ],
  },

})
