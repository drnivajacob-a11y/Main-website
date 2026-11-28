import {StrictMode} from 'react';
import {createRoot, hydrateRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {resolveAppView} from './utils/routes';

const root = document.getElementById('root')!;
const app = (
  <StrictMode>
    <App />
  </StrictMode>
);
if (root.dataset.prerender === 'home' && resolveAppView(location.pathname, location.hash, false) === 'patient-home') {
  hydrateRoot(root, app);
} else {
  createRoot(root).render(app);
}
