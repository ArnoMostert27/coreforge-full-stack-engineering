import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Display & accessibility (Dec 2026)
// Every stylesheet uses fixed px font sizes. This build step rewrites them so
// the "Text size" setting can scale all text from one place:
//   font-size: 13px   ->  font-size: calc(13px * var(--cf-text-scale, 1))
// It also keeps vh / vw heights correct when "Display size" zooms the page in
// a normal browser:
//   100vh             ->  calc(100vh / var(--cf-zoom, 1))
// Source CSS files are not changed; this happens while Vite builds.
function cfDisplayScale() {
  const scaleSize = (n) => `calc(${n}px * var(--cf-text-scale, 1))`
  return {
    name: 'cf-display-scale',
    enforce: 'pre',
    transform(code, id) {
      if (!/\.css(\?|$)/.test(id) || id.includes('node_modules')) return null
      let out = code.replace(/(font-size\s*:\s*)(\d+(?:\.\d+)?)px/g, (_m, prop, n) => prop + scaleSize(n))
      // font shorthand, e.g. "font: 600 12px var(--cf-font-sans)" or "12px/1.4"
      out = out.replace(/(\bfont\s*:[^;{}]*?)(\d+(?:\.\d+)?)px/g, (_m, before, n) => before + scaleSize(n))
      out = out.replace(/(-?\d+(?:\.\d+)?)(dvh|svh|lvh|vh|vw)\b/g, (_m, n, unit) => `calc(${n}${unit} / var(--cf-zoom, 1))`)
      return { code: out, map: null }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [cfDisplayScale(), react()],
})
