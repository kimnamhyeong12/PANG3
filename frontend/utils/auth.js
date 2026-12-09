import * as SecureStore from 'expo-secure-store';
import { fetch as expoFetch } from 'expo/fetch';
import { createChangeSync } from './changeSync';
import { createSessionClient } from './sessionClient';
import { File, Paths, Directory } from 'expo-file-system';
import { prepareMutation, finishMutation } from './mutationKeys';
import { kakaoLocalRequest } from './kakaoLocal';
import { notifySubscriptionRequired } from './subscriptionAccess';

const KEY = 'pang3.auth.session.v1';
const listeners = new Set();
export const session = createSessionClient({
  baseUrl: process.env.EXPO_PUBLIC_API_BASE_URL || '', transport: expoFetch,
  storage: {
    async get() { const value = await SecureStore.getItemAsync(KEY); return value ? JSON.parse(value) : null; },
    set: (value) => SecureStore.setItemAsync(KEY, JSON.stringify(value), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }),
    remove: () => SecureStore.deleteItemAsync(KEY),
  },
  onExpired: () => listeners.forEach((listener) => listener()),
});
export const liveSync = createChangeSync({ request: (path, options) => session.fetch(`${process.env.EXPO_PUBLIC_API_BASE_URL || ''}${path}`, options) });
export const apiFetch = async (url, options = {}) => {
  ({ url, options } = kakaoLocalRequest(url, options, process.env.EXPO_PUBLIC_API_BASE_URL || ''));
  const pathname = new URL(String(url)).pathname;
  const mutation = prepareMutation(url, options);
  const response = await session.fetch(url, mutation ? { ...options, headers: { ...options.headers, 'Idempotency-Key': mutation.key } } : options);
  if (response.status === 402) notifySubscriptionRequired();
  if (response.ok && mutation) finishMutation(mutation, await response.clone().json().catch(() => null));
  if (response.ok && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(options.method)) {
    if (pathname.startsWith('/api/locations') || pathname.startsWith('/api/task-progress')) {
      const data = await response.clone().json().catch(() => null);
      liveSync.noteMutation(options.method, pathname, data);
    }
  }
  return response;
};
export const subscribeAuthExpired = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export async function protectedImageSource(uri) {
  const base = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (!base || !uri?.startsWith(`${base}/api/files/`)) return { uri };
  return { uri, headers: await session.headers() };
}

export async function downloadProtectedFile(url, name = 'report.hwpx') {
  const response = await apiFetch(url);
  if (!response.ok) throw new Error('파일을 다운로드하지 못했습니다.');
  const directory = new Directory(Paths.cache, 'protected-files');
  directory.create({ intermediates: true, idempotent: true });
  const file = new File(directory, `${Date.now()}-${Math.random().toString(36).slice(2)}-${name}`);
  file.write(new Uint8Array(await response.arrayBuffer()));
  return file.uri;
}
export async function localImageForEditing(uri) {
  const base = process.env.EXPO_PUBLIC_API_BASE_URL;
  return base && uri?.startsWith(`${base}/api/files/`) ? downloadProtectedFile(uri, 'photo.jpg') : uri;
}
