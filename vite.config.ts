import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 使用相对路径 base，便于直接部署到 GitHub Pages
export default defineConfig({
  base: './',
  plugins: [react()],
});
