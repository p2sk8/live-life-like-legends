import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 600, // the three.js chunk alone is ~530 kB
    rolldownOptions: {
      output: {
        // three.js in its own chunk: it rarely changes, so browsers keep it cached across game updates
        codeSplitting: { groups: [{ name: 'three', test: /node_modules[\/]three/ }] },
      },
    },
  },
});
