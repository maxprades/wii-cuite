import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/nunito';
import './common/styles.css';

// Le téléphone ne charge jamais la scène 3D : deux points d'entrée séparés.
const TvApp = lazy(() => import('./tv/TvApp.tsx'));
const PhoneApp = lazy(() => import('./phone/PhoneApp.tsx'));
const Studio = lazy(() => import('./studio/Studio.tsx'));

const path = window.location.pathname;
const isPhone = path === '/rejoindre' || path.startsWith('/j/');
document.body.classList.add(isPhone ? 'is-phone' : 'is-tv');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<div className="boot">Wii Cuite</div>}>{path === '/studio' ? <Studio /> : isPhone ? <PhoneApp /> : <TvApp />}</Suspense>
  </StrictMode>,
);
