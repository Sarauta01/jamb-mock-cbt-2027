import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    void navigator.serviceWorker
      .getRegistrations()
      .then(async (registrations) => {
        if (registrations.length === 0) return;
        const hadController = Boolean(navigator.serviceWorker.controller);
        await Promise.all(registrations.map((reg) => reg.unregister()));
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((key) => caches.delete(key)));
        }
        const flagKey = 'naijaprep_dev_sw_cleared';
        if (hadController && !sessionStorage.getItem(flagKey)) {
          sessionStorage.setItem(flagKey, '1');
          window.location.reload();
        }
      })
      .catch(() => {
        // Ignore service worker cleanup errors in restricted iframes
      });
  } else {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return;
      if (localStorage.getItem('naijaprep_active_exam_backup')) return;
      refreshing = true;
      window.location.reload();
    });
    registerSW({ immediate: true });
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
