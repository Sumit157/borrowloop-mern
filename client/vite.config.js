import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // Rolldown's auto-chunking merges visi-react into the eager React
        // chunk (it shares react). Pin it to its own group — without its
        // dependencies, or React would ride along — so the dynamic import in
        // visiRuntime.js really defers it out of the first paint (D5.9).
        codeSplitting: {
          groups: [
            {
              name: 'visi',
              test: /node_modules[\\/]visi-react[\\/]/,
              includeDependenciesRecursively: false,
            },
          ],
        },
      },
    },
  },
});
