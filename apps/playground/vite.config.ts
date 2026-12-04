import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

export default defineConfig(({ mode }) => {
  const target = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'MODEL_').MODEL_PROXY_TARGET ?? 'http://127.0.0.1:8080'
  const parsed = new URL(target)
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password ||
      parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('MODEL_PROXY_TARGET must be an HTTP(S) origin without credentials or path')
  }
  return {
    plugins: [vue()],
    server: {
      host: '127.0.0.1',
      proxy: {
        '/api/llm': {
          target: parsed.origin,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/llm(?=\/|$)/, ''),
        },
      },
    },
  }
})
