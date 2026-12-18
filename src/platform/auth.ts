import {
  GoogleSignin,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';

import { AuthRequiredError } from '../domain/backup';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export { AuthRequiredError };

let configured = false;

export function ensureGoogleSignInConfigured(): void {
  if (configured) return;
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  if (!webClientId) {
    throw new Error(
      'Missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID. Add it to .env.local or EAS environment variables.',
    );
  }
  GoogleSignin.configure({
    webClientId,
    scopes: [DRIVE_FILE_SCOPE],
    offlineAccess: true,
  });
  configured = true;
}

export async function signInWithGoogle(): Promise<{ email: string; name: string | null }> {
  ensureGoogleSignInConfigured();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const response = await GoogleSignin.signIn();
  if (!isSuccessResponse(response)) {
    throw new AuthRequiredError('Google sign-in was cancelled.');
  }
  return {
    email: response.data.user.email,
    name: response.data.user.name ?? null,
  };
}

export async function signOutGoogle(): Promise<void> {
  try {
    ensureGoogleSignInConfigured();
    await GoogleSignin.signOut();
  } catch {
    // Ignore if already signed out or not configured
  }
}

export function getSignedInGoogleEmail(): string | null {
  try {
    return GoogleSignin.getCurrentUser()?.user.email ?? null;
  } catch {
    return null;
  }
}

export async function getGoogleAccessToken(): Promise<string> {
  ensureGoogleSignInConfigured();
  try {
    const current = GoogleSignin.getCurrentUser();
    if (!current) {
      const silent = await GoogleSignin.signInSilently();
      if (silent.type !== 'success') {
        throw new AuthRequiredError();
      }
    }
    const tokens = await GoogleSignin.getTokens();
    if (!tokens.accessToken) {
      throw new AuthRequiredError();
    }
    return tokens.accessToken;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (
      code === statusCodes.SIGN_IN_REQUIRED ||
      code === statusCodes.SIGN_IN_CANCELLED ||
      err instanceof AuthRequiredError
    ) {
      throw new AuthRequiredError();
    }
    throw err;
  }
}
