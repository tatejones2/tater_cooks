import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { RouterProvider, createBrowserRouter } from 'react-router';
import { Logo } from '../components/Logo';
import { ToastProvider } from '../components/Toast';
import { TimerProvider } from '../features/cooking-mode/timers';
import { ApiError, UNAUTHORIZED_EVENT, api } from '../lib/api';
import { keys } from '../lib/queries';
import { BASENAME } from '../lib/runtime';
import { LoginPage } from './LoginPage';
import { createRoutes } from './routes';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      refetchOnWindowFocus: false,
    },
  },
});

function AuthGate() {
  const qc = useQueryClient();
  const session = useQuery({ queryKey: keys.session, queryFn: api.session, staleTime: Infinity });
  const authMode = session.data?.mode ?? 'none';
  const router = useMemo(
    () => createBrowserRouter(createRoutes({ authMode, onSignedOut: () => qc.invalidateQueries({ queryKey: keys.session }) }), { basename: BASENAME }),
    [authMode, qc],
  );

  useEffect(() => {
    const onUnauthorized = () => void qc.invalidateQueries({ queryKey: keys.session });
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [qc]);

  if (session.isPending) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }} aria-busy="true">
        <Logo size="lg" />
      </div>
    );
  }
  if (session.isError) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
        <div style={{ display: 'grid', gap: 16, justifyItems: 'center' }}>
          <Logo size="lg" />
          <p>Couldn’t reach your cookbook server. {session.error.message}</p>
          <button type="button" className="btn btn-primary" onClick={() => session.refetch()}>
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (!session.data.authenticated) {
    return <LoginPage onSignedIn={() => qc.invalidateQueries({ queryKey: keys.session })} />;
  }
  return <RouterProvider router={router} />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <TimerProvider>
          <AuthGate />
        </TimerProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
