import { defineConfig } from 'vite'
export default defineConfig({
  build: {
    rolldownOptions: {
      onwarn(warning, defaultHandler) {
        if (
          warning.code === 'MODULE_LEVEL_DIRECTIVE' &&
          warning.message.includes('"use client"') &&
          warning.message.includes('node_modules/')
        )
          return
        defaultHandler(warning)
      },
    },
  },
  server: { proxy: { '/api': 'http://127.0.0.1:3001' }, port: 5173, strictPort: true },
})
