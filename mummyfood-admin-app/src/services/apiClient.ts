import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const ACCESS_TOKEN_KEY = 'mfh_admin_access_token';
const REFRESH_TOKEN_KEY = 'mfh_admin_refresh_token';
const SERVER_URL_KEY = 'mfh_admin_server_url';

async function secureGet(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return AsyncStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function secureSet(key: string, val: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(key, val);
    return;
  }
  await SecureStore.setItemAsync(key, val);
}

async function secureDel(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

let inMemoryAccessToken: string | null = null;
let inMemoryRefreshToken: string | null = null;
let inMemoryBaseUrl: string = (process.env.EXPO_PUBLIC_ADMIN_API_URL || '').replace(/\/$/, '');
let onAuthExpiredHandler: (() => void) | null = null;
let refreshPromise: Promise<boolean> | null = null;

export function setAuthExpiredCallback(cb: () => void) {
  onAuthExpiredHandler = cb;
}

export function getApiBaseUrl(): string {
  return inMemoryBaseUrl;
}

export async function setApiBaseUrl(url: string): Promise<string> {
  const clean = url.trim().replace(/\/$/, '');
  inMemoryBaseUrl = clean;
  await secureSet(SERVER_URL_KEY, clean);
  return clean;
}

export async function hydrateAuthStorage(): Promise<{
  baseUrl: string;
  hasTokens: boolean;
}> {
  const [savedUrl, acc, ref] = await Promise.all([
    secureGet(SERVER_URL_KEY),
    secureGet(ACCESS_TOKEN_KEY),
    secureGet(REFRESH_TOKEN_KEY),
  ]);
  if (savedUrl && savedUrl.trim()) {
    inMemoryBaseUrl = savedUrl.trim().replace(/\/$/, '');
  }
  inMemoryAccessToken = acc;
  inMemoryRefreshToken = ref;
  return {
    baseUrl: inMemoryBaseUrl,
    hasTokens: Boolean(acc || ref),
  };
}

export async function saveSessionTokens(accessToken: string, refreshToken: string) {
  inMemoryAccessToken = accessToken;
  inMemoryRefreshToken = refreshToken;
  await Promise.all([
    secureSet(ACCESS_TOKEN_KEY, accessToken),
    secureSet(REFRESH_TOKEN_KEY, refreshToken),
  ]);
}

export async function clearSessionTokens() {
  inMemoryAccessToken = null;
  inMemoryRefreshToken = null;
  await Promise.all([secureDel(ACCESS_TOKEN_KEY), secureDel(REFRESH_TOKEN_KEY)]);
}

export function getCurrentRefreshToken(): string | null {
  return inMemoryRefreshToken;
}

async function tryRefreshSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const baseUrl = getApiBaseUrl();
    if (!baseUrl || !inMemoryRefreshToken) return false;
    try {
      const res = await fetch(`${baseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: inMemoryRefreshToken }),
      });
      if (!res.ok) {
        await clearSessionTokens();
        return false;
      }
      const data = (await res.json()) as { accessToken?: string; refreshToken?: string };
      if (!data.accessToken || !data.refreshToken) {
        await clearSessionTokens();
        return false;
      }
      await saveSessionTokens(data.accessToken, data.refreshToken);
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export class ApiError extends Error {
  status: number;
  data?: any;
  constructor(message: string, status: number, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: { method?: string; body?: unknown; skipAuth?: boolean; timeoutMs?: number } = {}
): Promise<T> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    throw new ApiError('Backend server URL is not configured.', 0);
  }

  const exec = async (): Promise<Response> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (!options.skipAuth && inMemoryAccessToken) {
      headers.Authorization = `Bearer ${inMemoryAccessToken}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
    try {
      return await fetch(`${baseUrl}${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let res: Response;
  try {
    res = await exec();
  } catch (err: any) {
    throw new ApiError(
      err?.name === 'AbortError'
        ? 'Request timed out. Check internet & backend server.'
        : 'Cannot reach MummyFood Admin Backend. Check server URL and network.',
      0
    );
  }

  if (res.status === 401 && !options.skipAuth && inMemoryRefreshToken) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      res = await exec();
    } else {
      onAuthExpiredHandler?.();
      throw new ApiError('Session expired. Please sign in again.', 401);
    }
  }

  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }

  if (!res.ok) {
    throw new ApiError(json?.error || `Request failed (${res.status})`, res.status, json);
  }

  return json as T;
}

export async function downloadAndShareReport(
  path: string,
  filename: string,
  mimeType: string
) {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl || !inMemoryAccessToken) {
    throw new Error('Authentication required for export.');
  }

  const fullUrl = `${baseUrl}${path}`;

  if (Platform.OS === 'web') {
    const res = await fetch(fullUrl, {
      headers: { Authorization: `Bearer ${inMemoryAccessToken}` },
    });
    if (!res.ok) throw new Error('Export failed.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  const dir = new Directory(Paths.cache, 'reports');
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  const dest = new File(dir, filename);
  const downloaded = await File.downloadFileAsync(fullUrl, dest, {
    idempotent: true,
    headers: { Authorization: `Bearer ${inMemoryAccessToken}` },
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(downloaded.uri, {
      mimeType,
      dialogTitle: `Share ${filename}`,
    });
  }
}
