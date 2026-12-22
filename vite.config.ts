import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Rapier ships its wasm inlined, so one large chunk is expected.
  build: { chunkSizeWarningLimit: 6000 },
  test: { include: ['tests/**/*.test.ts'] },
});
