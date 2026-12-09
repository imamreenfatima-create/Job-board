import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Standard Google sign-in provider (does not force Workspace consent on initial login)
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

// Dedicated Google Sheets OAuth provider requested explicitly when connecting Google Sheets
export const googleSheetsProvider = new GoogleAuthProvider();
GOOGLE_WORKSPACE_SCOPES.forEach((scope) => {
  googleSheetsProvider.addScope(scope);
});
googleSheetsProvider.setCustomParameters({
  prompt: 'consent select_account',
  include_granted_scopes: 'true',
});
