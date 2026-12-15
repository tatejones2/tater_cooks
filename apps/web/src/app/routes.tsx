import type { RouteObject } from 'react-router';
import { Link } from 'react-router';
import { ImportPage } from '../features/importing/ImportPage';
import { RecipeDetailPage } from '../features/recipes/RecipeDetailPage';
import { EditRecipePage, NewRecipePage } from '../features/recipes/RecipeEditorPages';
import { FavoritesPage, HomePage } from '../features/recipes/HomePage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { AppShell } from './AppShell';

function NotFound() {
  return (
    <div className="container" style={{ paddingBlock: 80, display: 'grid', gap: 16, justifyItems: 'start' }}>
      <h1>Page not found</h1>
      <p className="muted">That page isn’t in this cookbook.</p>
      <Link to="/" className="btn btn-primary">
        Back to cookbook
      </Link>
    </div>
  );
}

function RouteError() {
  return (
    <div className="container" style={{ paddingBlock: 80, display: 'grid', gap: 16, justifyItems: 'start' }}>
      <h1>Something went wrong</h1>
      <p className="muted">This page hit an unexpected error. Your recipes are safe.</p>
      <a href={import.meta.env.BASE_URL} className="btn btn-primary">
        Reload cookbook
      </a>
    </div>
  );
}

export function createRoutes({ authMode, onSignedOut }: { authMode: 'password' | 'proxy' | 'none'; onSignedOut: () => void }): RouteObject[] {
  return [
    {
      element: <AppShell />,
      errorElement: <RouteError />,
      children: [
        { path: '/', element: <HomePage /> },
        { path: '/favorites', element: <FavoritesPage /> },
        { path: '/recipes/new', element: <NewRecipePage /> },
        { path: '/recipes/:id', element: <RecipeDetailPage /> },
        { path: '/recipes/:id/edit', element: <EditRecipePage /> },
        { path: '/import', element: <ImportPage /> },
        { path: '/settings', element: <SettingsPage authMode={authMode} onSignedOut={onSignedOut} /> },
        { path: '*', element: <NotFound /> },
      ],
    },
  ];
}
