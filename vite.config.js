import { defineConfig } from 'vite';

// Third-party notices kept in the single-file build, where the bundler strips the original headers.
const NOTICE = `<!--
  404 Breaker · https://github.com/jaysalvat/404-breaker
  (c) 2026 Jay Salvat · https://jaysalvat.com · MIT License

  Bundles three.js (c) three.js authors, MIT License · https://threejs.org
  Font "Press Start 2P" (c) CodeMan38, SIL Open Font License 1.1
  Colours: Sweetie 16 palette by GrafxKid
-->
`;

/**
 * Folds the JS and CSS emitted by the build into the HTML page and renames it 404.html,
 * so the whole game ships as one file that works from any URL the server answers with a 404.
 */
function singleFile() {
  return {
    name: 'single-file-404',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = Object.values(bundle).find((f) => f.fileName.endsWith('.html'));
      if (!html) return;
      let page = String(html.source);
      for (const file of Object.values(bundle)) {
        const name = file.fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (file.type === 'chunk') {
          const code = file.code.replace(/<\/script/gi, '<\\/script');
          page = page.replace(new RegExp(`<script[^>]*src="[^"]*${name}"[^>]*></script>`), () => `<script type="module">${code}</script>`);
        } else if (file.fileName.endsWith('.css')) {
          page = page.replace(new RegExp(`<link[^>]*href="[^"]*${name}"[^>]*>`), () => `<style>${file.source}</style>`);
        } else continue;
        delete bundle[file.fileName];
      }
      html.source = page.replace(/<!doctype html>\s*/i, (doctype) => doctype.trim() + '\n' + NOTICE);
      html.fileName = '404.html';
    },
  };
}

export default defineConfig(({ mode, command }) => {
  const single = mode === 'single';
  return {
    base: './',
    // the test helpers on window.__game only exist under `npm run dev`, whatever NODE_ENV says
    define: { __DEV__: command === 'serve' },
    plugins: single ? [singleFile()] : [],
    build: {
      outDir: single ? 'dist-404' : 'dist',
      // one file means everything inline: font, styles, scripts
      assetsInlineLimit: single ? Number.MAX_SAFE_INTEGER : 4096,
      cssCodeSplit: !single,
      modulePreload: single ? false : undefined,
      chunkSizeWarningLimit: 900,
    },
  };
});
