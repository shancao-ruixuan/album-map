import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // 相对路径：支持部署在子目录（如腾讯云静态托管 /apple-map-picture）
  base: './',
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
});
