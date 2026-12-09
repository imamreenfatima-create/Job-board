import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Case A Tier 1: Global Google Maps auth & console quota listener
(window as unknown as Record<string, unknown>).gm_authFailure = () => {
  window.dispatchEvent(
    new CustomEvent('gmp-quota-exceeded', {
      detail: 'Google Maps API authentication or quota failure.',
    })
  );
};

const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
  const message = args
    .map((arg) =>
      typeof arg === 'string' ? arg : (arg as { message?: string })?.message || ''
    )
    .join(' ');
  if (
    message.includes('Google Maps JavaScript API') &&
    (message.includes('OverQuotaMapError') ||
      message.includes('ApiNotActivatedMapError') ||
      message.includes('QuotaExceeded'))
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: message }));
  }
  originalConsoleError.apply(console, args);
};

createRoot(document.getElementById('root')!).render(<App />);
