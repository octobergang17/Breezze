import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { queryClient } from '@/lib/queryClient';
import { routes } from '@/routes';
import '@/styles/global.css';

const router = createBrowserRouter(routes);
const launch = document.getElementById('breezze-launch');

function App() {
  useLayoutEffect(() => {
    if (!launch || launch.inert) return;
    document.documentElement.removeAttribute('data-launching');
    performance.mark('breezze:app-ready');
    // Skip the fade when the app commits before the mark becomes visible.
    const mark = launch.querySelector('img');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        !mark?.naturalWidth || Number(getComputedStyle(mark).opacity) < 0.5 ||
        launch.hasAttribute('data-slow') || launch.hasAttribute('data-failed')) {
      launch.remove();
      return;
    }

    launch.inert = true;
    launch.style.pointerEvents = 'none';
    const reveal = launch.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out' });
    void reveal.finished.then(() => launch.remove(), () => launch.remove());
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

createRoot(document.getElementById('root')!, {
  onUncaughtError(error) {
    launch?.setAttribute('data-failed', '');
    window.reportError(error);
  },
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Registration is production-only; local development must never serve stale bundles.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  void navigator.serviceWorker.register('/offline-shell.js').catch(() => {
    // Online use remains available when a browser denies service workers.
  });
}
