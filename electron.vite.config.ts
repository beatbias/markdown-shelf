import { resolve } from 'path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

const MAIN_BUNDLED_ESM_DEPS = [
  'unified',
  'remark-parse',
  'remark-gfm',
  'remark-math',
  'remark-rehype',
  'rehype-katex',
  'rehype-sanitize',
  'rehype-stringify',
  'unist-util-visit',
  'mdast-util-to-string'
];

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: MAIN_BUNDLED_ESM_DEPS })],
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    }
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer'),
        '@shared': resolve('src/shared')
      }
    },
    plugins: [react()]
  }
});
