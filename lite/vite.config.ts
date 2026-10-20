import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// base './' → los assets se resuelven relativos: funciona en public_html o en una subcarpeta.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2020', sourcemap: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
})
