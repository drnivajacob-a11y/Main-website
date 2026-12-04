import type { AppView } from '../types';

export const isPortalPath = (pathname: string) => pathname.replace(/\/+$/, '') === '/portal';

export function resolveAppView(pathname: string, hash: string, authenticated: boolean): AppView {
  if (isPortalPath(pathname)) return authenticated ? 'admin' : 'admin-login';
  if (pathname.replace(/\/+$/, '') === '/review') return 'patient-review';
  if (['#booking', '#book'].includes(hash.toLowerCase())) return 'patient-booking';
  return 'patient-home';
}

export function pathForView(view: AppView): string {
  if (view === 'admin' || view === 'admin-login') return '/portal';
  return view === 'patient-booking' ? '/#booking' : '/';
}
