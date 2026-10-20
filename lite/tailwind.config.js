/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
      colors: {
        ink: { DEFAULT: '#0f172a', soft: '#475569', mute: '#64748b' },
        paper: '#fafaf9',
        line: '#e7e5e4',
        brand: { DEFAULT: '#1d4ed8', dark: '#1e40af', soft: '#eff4ff' },
      },
      boxShadow: {
        card: '0 1px 2px rgb(15 23 42 / 0.04), 0 4px 16px -4px rgb(15 23 42 / 0.06)',
      },
    },
  },
  plugins: [],
}
