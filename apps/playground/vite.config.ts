import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { localModelProxy } from './dev/local-model-proxy.ts'

export default defineConfig({
  plugins: [vue(), localModelProxy()],
  server: { host: '127.0.0.1' },
})
