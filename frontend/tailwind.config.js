/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        twin: {
          bg: '#0B0F19',
          surface: '#111827',
          surfaceElevated: '#162238',
          surfaceHover: '#1B2A44',
          border: '#1F2E45',
          borderLight: '#2D3F5D',
          accent: '#2563EB',
          accentHover: '#1D4ED8',
          accentGlow: 'rgba(37, 99, 235, 0.15)',
          text: '#F3F4F6',
          textMuted: '#94A3B8',
          textDim: '#64748B',
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Menlo', 'monospace']
      }
    },
  },
  plugins: [],
}
