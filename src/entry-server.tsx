import {StrictMode} from 'react';
import {renderToString} from 'react-dom/server';
import App from './App';

// Only the public, unauthenticated initial view is rendered. Effects, API calls,
// browser storage and appointment records are never run or loaded at build time.
export function renderPublicHome() {
  return renderToString(<StrictMode><App/></StrictMode>);
}
