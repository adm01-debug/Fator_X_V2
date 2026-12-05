import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'path';
import { componentTagger } from 'lovable-tagger';
import { visualizer } from 'rollup-plugin-visualizer';
import pkg from './package.json';

// Etapas 047, 049 e 050 do docs/qa/04-PLANO.md.
// `X-Frame-Options`, `X-Content-Type-Options` e `Permissions-Policy` sao IGNORADOS
// pelo navegador em `<meta http-equiv>` — o Chromium recusa o primeiro em voz alta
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
    alias: {
      '@': path.resolve(__dirname, './src'),
      react: path.resolve(__dirname, 'node_modules/react'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
    },
    dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
  },
  build: {
    // Sourcemaps só em dev (produção mantém apenas via Sentry upload no CI).
    sourcemap: mode !== 'production',
    target: 'es2020',
    cssCodeSplit: true,
    // Aumenta o limite pois hoje separamos bundles grandes intencionalmente (ex: reactflow, tiptap).
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Estratégia de chunking granular — reduz o bundle inicial (LCP/TTI):
        //   • React/Router/Query/Supabase carregam em toda rota → chunks fixos.
        //   • Bibliotecas pesadas de rotas específicas (reactflow, tiptap, recharts,
        //     dagre, jspdf, react-day-picker) vão em chunks próprios e só chegam ao
        //     cliente quando a página que as usa é acessada.
        //   • Todo o restante dos @radix-ui agrupa em `vendor-radix` para maximizar
        //     hit-rate de cache entre releases (evita chunks minúsculos).
        manualChunks(id) {
          // Módulos virtuais do próprio Vite (`\0vite/preload-helper.js`,
          // `commonjsHelpers.js`): não são pacotes e não têm árvore de
          // dependência, então sem nome o Rollup os junta no chunk
          // compartilhado de maior consumo — foi assim que o helper de
          // preload acabou dentro de `vendor-pdf` e a entrada passou a
          // baixar 618 KB de jspdf só para fazer um import dinâmico.
          if (id.includes('vite/preload-helper') || id.includes('vite/modulepreload-polyfill'))
            return 'vendor-boot';
          if (!id.includes('node_modules')) return undefined;

          if (id.includes('react-router')) return 'vendor-router';
          if (
            id.match(/node_modules\/(react|react-dom|scheduler|react-is)\//) ||
            id.includes('use-sync-external-store')
          )
            return 'vendor-react';
          if (id.includes('@tanstack/')) return 'vendor-query';
          if (id.includes('@supabase/') || id.includes('@lovable.dev/cloud-auth-js'))
            return 'vendor-supabase';

          // `/graphlib/` (não `graphlib` solto): o nome também aparece em
          // outros pacotes; com barra só casa o diretório do pacote.
          if (
            id.includes('reactflow') ||
            id.includes('@reactflow') ||
            id.includes('/dagre/') ||
            id.includes('/graphlib/')
          )
            return 'vendor-flow';
          // `prosemirror-*` é o motor do tiptap e `linkifyjs` o plugin de link:
          // nenhum dos dois tem "@tiptap" no caminho, então ficavam no vendor.
          if (
            id.includes('@tiptap') ||
            id.includes('/lowlight/') ||
            id.includes('/highlight.js/') ||
            id.includes('/prosemirror-') ||
            id.includes('/linkifyjs/')
          )
            return 'vendor-editor';
          if (id.includes('/recharts/') || id.includes('/d3-') || id.includes('/decimal.js-light/'))
            return 'vendor-charts';
          // Com barra: `includes('jspdf')` casava o caminho virtual
          // `\0vite/preload-helper.js`, que carrega o `__vitePreload` — daí o
          // helper ir parar no chunk de PDF e a entrada importá-lo.
          if (id.includes('/jspdf/') || id.includes('/html2canvas/') || id.includes('/canvg/'))
            return 'vendor-pdf';
          if (id.includes('react-day-picker') || id.includes('date-fns')) return 'vendor-date';
          if (id.includes('framer-motion')) return 'vendor-motion';
          if (id.includes('lucide-react')) return 'vendor-icons';
          // `vaul` e `cmdk` são wrappers de Radix: pondo os dois aqui, a aresta
          // `vendor → vendor-radix` (que gerava "Circular chunk") desaparece.
          if (
            id.includes('@radix-ui') ||
            id.includes('/@floating-ui/') ||
            id.includes('/aria-hidden/') ||
            id.includes('/react-remove-scroll') ||
            id.includes('/vaul/') ||
            id.includes('/cmdk/')
          )
            return 'vendor-radix';
          if (id.includes('@sentry')) return 'vendor-sentry';

          // `undefined` = "decida você, Rollup". Um nome fixo aqui poria no
          // primeiro paint toda dependência não classificada — inclusive as
          // alcançadas só por `import()` dinâmico (pdfjs, mammoth) — anulando
          // o code-splitting.
          return undefined;
        },
      },
    },
  },
}));
