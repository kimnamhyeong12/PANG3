import * as store from 'expo-iap';
import { Platform } from 'react-native';
import { apiFetch } from '../utils/auth';
import { createPlayBillingFlow } from '../utils/playBillingFlow';

export function createPlayBilling(callbacks) {
  return createPlayBillingFlow({ ...callbacks, store, platform: Platform.OS, request: async (path, body) => {
    const response = await apiFetch(`${process.env.EXPO_PUBLIC_API_BASE_URL || ''}/api/billing/play${path}`,
      body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    if (!response.ok) throw Error('purchase-verification-unavailable');
    return response.json();
  } });
}
