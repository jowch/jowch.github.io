import { defineConfig } from 'astro/config'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  site: 'https://jowch.github.io',
  trailingSlash: 'ignore',
  // EndeavorMCP is covered on Endeavor's page
  redirects: { '/projects/endeavor-mcp': '/projects/endeavor/' },
  markdown: { syntaxHighlight: false },
  vite: { plugins: [tailwindcss()] },
})
