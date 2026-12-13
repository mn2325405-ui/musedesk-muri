import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

const App = lazy(() => import('./App'));
const QuickAskWindow = lazy(() =>
  import('./components/QuickAskWindow').then((m) => ({ default: m.QuickAskWindow }))
);
const SnipOverlay = lazy(() =>
  import('./components/SnipOverlay').then((m) => ({ default: m.SnipOverlay }))
);

const hash = window.location.hash;
const RootView =
  hash === '#quick-ask'
    ? QuickAskWindow
    : hash === '#snip-overlay'
      ? SnipOverlay
      : App;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <RootView />
    </Suspense>
  </StrictMode>
);
