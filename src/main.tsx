import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initWebVitals } from './lib/webVitals';
import { initGlobalErrorHandlers } from './lib/logger';
import { reportEnvStatus } from './config/env';
import { initSentry } from './lib/sentry';
import { bootstrapLangfuseExporter } from './components/monitoring/LangfuseExporterDialog';

// Initialize Sentry first so subsequent errors are captured
initSentry();

// Initialize global error handlers before rendering
initGlobalErrorHandlers();

// Diz no log quais VITE_* obrigatorias faltam; nao derruba o boot (ver src/config/env.ts)
reportEnvStatus();

// Hydrate Langfuse exporter from persisted config (if enabled)
bootstrapLangfuseExporter();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Initialize Web Vitals monitoring
initWebVitals();

// Register Service Worker for PWA support (T15)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        // Check for updates every hour while the app is open
        setInterval(
          () => {
            registration.update().catch(() => {
              /* noop */
            });
          },
          60 * 60 * 1000,
        );
      })
      .catch(() => {
        // SW registration is best-effort; app must work without it
      });
  });
}
