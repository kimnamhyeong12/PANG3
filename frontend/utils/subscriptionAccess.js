// A 402 refreshes the server-owned entitlement. Local storage never unlocks business data.
const listeners = new Set();
export const notifySubscriptionRequired = () => listeners.forEach(listener => listener());
export const subscribeSubscriptionRequired = listener => { listeners.add(listener); return () => listeners.delete(listener); };
