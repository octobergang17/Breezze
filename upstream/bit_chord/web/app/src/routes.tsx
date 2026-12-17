import { Navigate, type RouteObject } from 'react-router';
import { notFound, pageElement, PageLoadError, pages } from '@/pageRegistry';
import { AppShell } from '@/shell/AppShell';

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    errorElement: <PageLoadError />,
    children: [
      { index: true, element: <Navigate to={navigator.onLine ? '/home' : '/offline'} replace /> },
      ...[...pages, notFound].map((page) => ({
        path: page.path,
        element: pageElement(page),
        errorElement: <PageLoadError />,
      })),
    ],
  },
];
