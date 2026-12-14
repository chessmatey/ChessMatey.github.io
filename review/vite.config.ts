import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Served by chessmatey at /review/ (see .github/workflows/pages.yml). `npm run dev` uses the same base.
export default defineConfig({
  base: '/review/',
  plugins: [react(), tailwindcss()],
  test: { environment: 'node' },
})
