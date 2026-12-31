import { defineConfig, type Plugin } from 'vite';
import { readFileSync, writeFileSync } from 'fs';
import react from '@vitejs/plugin-react-swc';
import path from 'path';
import { componentTagger } from 'lovable-tagger';
import { visualizer } from 'rollup-plugin-visualizer';
import pkg from './package.json';

// Etapas 047, 049 e 050 do docs/qa/04-PLANO.md.
// `X-Frame-Options`, `X-Content-Type-Options` e `Permissions-Policy` sao IGNORADOS
// pelo navegador em `<meta http-equiv>` Ã¢â‚¬â€ o Chromium recusa o primeiro em voz alta
// ("may only be set via an HTTP header"). Enquanto estavam so no index.html nao
// havia protecao nenhuma contra clickjacking. Aqui eles passam a ser cabecalho de
// verdade em dev e preview; em producao, no `vercel.json` (o mesmo conteudo).
// `frame-ancestors` tambem nao vale em meta, por isso a CSP e servida como
// cabecalho com ele.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.gpteng.co https://*.lovable.app https://*.lovable.dev",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com https://cdn.gpteng.co",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.lovable.app https://*.lovable.dev https://cdn.gpteng.co https://api.anthropic.com https://openrouter.ai https://api-inference.huggingface.co https://*.sentry.io https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io",
  "frame-src 'self' https://*.lovable.app https://*.lovable.dev",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Permissions-Policy':
    'camera=(), microphone=(self), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=()',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': CSP,
};

// O `sw.js` sai de `public/` como estÃ¡: sem um nome de cache novo a cada build, o
// navegador nÃ£o vÃª mudanÃ§a no arquivo e o cache do deploy anterior nunca Ã© apagado.
export function swCacheVersion(buildId = Date.now().toString(36)): Plugin {
  let outDir = 'dist';
  return {
    name: 'sw-cache-version',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    // `writeBundle`, nÃ£o `closeBundle`: este tambÃ©m roda quando o build falha, e o
    // ENOENT daqui esconderia o erro de compilaÃ§Ã£o.
    writeBundle() {
      const file = path.join(outDir, 'sw.js');
      const source = readFileSync(file, 'utf8');
      const marker = /const CACHE_VERSION = '[^']*';/;
      if (!marker.test(source)) this.error('sw.js sem CACHE_VERSION para versionar');
      writeFileSync(file, source.replace(marker, `const CACHE_VERSION = 'fator-x-${buildId}';`));
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: {
    host: '::',
    port: 8080,
    headers: SECURITY_HEADERS,
    hmr: {
      overlay: false,
    },
  },
  preview: {
    host: '::',
    port: 8080,
    headers: SECURITY_HEADERS,
  },
  plugins: [
    swCacheVersion(),
    react(),
    mode === 'development' && componentTagger(),
    mode === 'production' &&
      visualizer({
        filename: 'dist/bundle-report.html',
        open: false,
        gzipSize: true,
        brotliSize: true,
      }),
  ].filter(Boolean),
  resolve: {
    alias: [
      // lucide-react 1.x: o barrel faz `import * as index from './icons/index.mjs'` e
      // reexporta `icons`, o que anula o tree-shaking e levava vendor-icons a 222 KB
      // (budget 154 KB). O shim reexporta so os icones usados; o regex e exato para
      // nao capturar o subpath `lucide-react/icons/<arquivo>` que o shim consome.
      { find: /^lucide-react$/, replacement: path.resolve(__dirname, './scripts/shims/lucide.ts') },
      { find: '@', replacement: path.resolve(__dirname, './src') },
      { find: 'react', replacement: path.resolve(__dirname, 'node_modules/react') },
      { find: 'react-dom', replacement: path.resolve(__dirname, 'node_modules/react-dom') },
    ],
    dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
  },
  build: {
    // Sourcemaps sÃƒÂ³ em dev (produÃƒÂ§ÃƒÂ£o mantÃƒÂ©m apenas via Sentry upload no CI).
    sourcemap: mode !== 'production',
    target: 'es2020',
    cssCodeSplit: true,
    // Aumenta o limite pois hoje separamos bundles grandes intencionalmente (ex: reactflow, tiptap).
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Estrategia de chunking granular -> reduz o bundle inicial (LCP/TTI):
        //   - React/Router/Query/Supabase carregam em toda rota -> chunks fixos.
        //   - Bibliotecas pesadas de rotas especificas (reactflow, tiptap, recharts,
        //     dagre, jspdf, react-day-picker) vao em chunks proprios e so chegam ao
        //     cliente quando a pagina que as usa e acessada.
        //   - Todo o restante dos @radix-ui agrupa em `vendor-radix` para maximizar
        //     hit-rate de cache entre releases (evita chunks minusculos).
        //
        // Vite 8 usa Rolldown como bundler: a forma-funcao do `manualChunks` legado e
        // aceita mas NAO aplicada (react-dom foi parar em `vendor-charts`, 186 KB
        // gzip, e `vendor-react` ficou com 0,2 KB). A API suportada e
        // `codeSplitting.groups`, com `test` por modulo e `priority` explicita (maior
        // vence e remove o modulo dos demais grupos), reproduzindo a precedencia.
        codeSplitting: {
          groups: [
            // Modulos virtuais do proprio Vite (\0vite/preload-helper.js,
            // modulepreload-polyfill): o id comeca com \0, entao a comparacao e por
            // substring - regex ancorada em inicio/barra nao casa. Sem grupo, o
            // helper de preload cai em `vendor-pdf` e a entrada importa o jspdf
            // inteiro (225 KB gzip) em toda rota so para resolver um import dinamico.
            {
              name: 'vendor-boot',
              priority: 1000,
              test: (id: string) =>
                id.includes('vite/preload-helper') || id.includes('modulepreload-polyfill'),
            },
            { name: 'vendor-router', priority: 950, test: 'react-router' },
            {
              name: 'vendor-react',
              priority: 900,
              test: (id: string) =>
                /node_modules[\\/](react|react-dom|scheduler|react-is)[\\/]/.test(id) ||
                id.includes('use-sync-external-store'),
            },
            { name: 'vendor-query', priority: 850, test: '@tanstack/' },
            {
              name: 'vendor-supabase',
              priority: 800,
              test: (id: string) =>
                id.includes('@supabase/') || id.includes('@lovable.dev/cloud-auth-js'),
            },
            // `[\\/]graphlib[\\/]` (nao `graphlib` solto): o nome tambem aparece em
            // outros pacotes; com barra so casa o diretorio do pacote.
            {
              name: 'vendor-flow',
              priority: 750,
              test: (id: string) =>
                id.includes('reactflow') ||
                id.includes('@reactflow') ||
                id.includes('/dagre/') ||
                id.includes('/graphlib/'),
            },
            // `prosemirror-*` e o motor do tiptap e `linkifyjs` o plugin de link:
            // nenhum tem "@tiptap" no caminho, entao ficavam no vendor.
            {
              name: 'vendor-editor',
              priority: 700,
              test: (id: string) =>
                id.includes('@tiptap') ||
                id.includes('/lowlight/') ||
                id.includes('/highlight.js/') ||
                id.includes('/prosemirror-') ||
                id.includes('/linkifyjs/'),
            },
            {
              name: 'vendor-charts',
              priority: 650,
              test: (id: string) =>
                id.includes('/recharts/') ||
                id.includes('/d3-') ||
                id.includes('/decimal.js-light/'),
            },
            // Com barra: `includes('jspdf')` casava o caminho virtual do preload
            // helper e fazia a entrada baixar o chunk de PDF.
            {
              name: 'vendor-pdf',
              priority: 600,
              test: (id: string) =>
                id.includes('/jspdf/') || id.includes('/html2canvas/') || id.includes('/canvg/'),
            },
            {
              name: 'vendor-date',
              priority: 550,
              test: (id: string) => id.includes('react-day-picker') || id.includes('date-fns'),
            },
            { name: 'vendor-motion', priority: 500, test: 'framer-motion' },
            { name: 'vendor-icons', priority: 450, test: 'lucide-react' },
            // `vaul` e `cmdk` sao wrappers de Radix: pondo os dois aqui, a aresta
            // `vendor -> vendor-radix` (que gerava "Circular chunk") desaparece.
            {
              name: 'vendor-radix',
              priority: 400,
              test: (id: string) =>
                id.includes('@radix-ui') ||
                id.includes('/@floating-ui/') ||
                id.includes('/aria-hidden/') ||
                id.includes('/react-remove-scroll') ||
                id.includes('/vaul/') ||
                id.includes('/cmdk/'),
            },
            { name: 'vendor-sentry', priority: 350, test: '@sentry' },
          ],
        },
      },
    },
  },
}));
