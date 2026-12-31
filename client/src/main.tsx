import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/nunito';
import './common/styles.css';
import { isJoinPage, isStudio } from './common/links.ts';
import { initSocket } from './common/socket.ts';

// Le téléphone ne charge jamais la scène 3D : deux points d'entrée séparés.
const TvApp = lazy(() => import('./tv/TvApp.tsx'));
const PhoneApp = lazy(() => import('./phone/PhoneApp.tsx'));
const Studio = lazy(() => import('./studio/Studio.tsx'));

const isPhone = isJoinPage();
document.body.classList.add(isPhone ? 'is-phone' : 'is-tv');

if (!isStudio()) await initSocket(isPhone ? 'phone' : 'tv');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<div className="boot">Wii Cuite</div>}>{isStudio() ? <Studio /> : isPhone ? <PhoneApp /> : <TvApp />}</Suspense>
  </StrictMode>,
);
