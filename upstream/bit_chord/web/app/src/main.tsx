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
    launch?.remove();
    document.documentElement.removeAttribute('data-launching');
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
