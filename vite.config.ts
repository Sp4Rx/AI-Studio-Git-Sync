import {crx} from '@crxjs/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import manifest from './manifest.json' with {type: 'json'};

const rootDir = import.meta.dirname;

export default defineConfig(({command}) => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      crx({manifest}),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          sidepanel: path.resolve(rootDir, 'index.html'),
        },
      },
    },
    server: {
      port: 3000,
      strictPort: false,
      hmr: command === 'serve' ? process.env.DISABLE_HMR !== 'true' : false,
      // Use ignored glob instead of null so @crxjs/vite-plugin crx:hmr reads watch.ignored safely
      watch: process.env.DISABLE_HMR === 'true' ? {ignored: ['**/*']} : {},
    },
  };
});
