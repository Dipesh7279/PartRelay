import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    root: 'client',
    plugins: [react(), tailwind()],
    server: {
      host: 'localhost', port: 5173, strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${process.env.PORT ?? env.PORT ?? 3001}` }
    },
    build: {
      outDir: '../dist', emptyOutDir: true,
      rollupOptions: { output: { manualChunks(id) {
        if (/node_modules[\\/](?:react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
        if (/node_modules[\\/](?:react-router|react-router-dom)[\\/]/.test(id)) return 'router';
      } } }
    }
  };
});
