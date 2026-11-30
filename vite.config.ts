import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(({ command, isPreview }) => ({
  // Dev server on https (self-signed) so phones on the LAN get camera access; `vite preview` stays plain http for e2e.
  plugins: [react(), tailwindcss(), ...(command === 'serve' && !isPreview ? [basicSsl()] : [])],
  worker: { format: 'es' },
  server: { host: true },
  test: { include: ['src/**/*.test.ts'] },
}) as any);
