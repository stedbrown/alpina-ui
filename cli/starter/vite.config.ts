import { defineConfig } from 'vite'

// All entries in this starter run in the browser. Alpina also ships the same
// modules to React Server Component projects, where the directives are needed.
export default defineConfig({
  build: {
    rolldownOptions: {
      onLog(level, log, forward) {
        if (log.code === 'MODULE_LEVEL_DIRECTIVE' && log.message.includes('use client')) return
        forward(level, log)
      },
    },
  },
})
