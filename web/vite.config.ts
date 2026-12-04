import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // only html2pdf (lazy-loaded when someone clicks « Télécharger le PDF ») is over 500 kB
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      output: {
        // keep the big, rarely-needed PDF engine and the vendor libs out of the entry chunk
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
            { name: 'vendor', test: /node_modules[\\/](pocketbase|@tanstack|motion|qrcode)[\\/]/ },
          ],
        },
      },
    },
  },
})
