// Lightweight cross-tab & same-tab synchronization bus (BroadcastChannel + localStorage fallback)

const CHANNEL_NAME = 'rk_nutrition_sync';
const STORAGE_PULSE_KEY = 'rk_sync_pulse';

let sharedChannel = null;
if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
  try {
    sharedChannel = new BroadcastChannel(CHANNEL_NAME);
  } catch {
    sharedChannel = null;
  }
}

export const broadcastSync = (topic, meta = {}) => {
  if (typeof window === 'undefined') return;
  const payload = { topic, meta, ts: Date.now() };
  try {
    sharedChannel?.postMessage(payload);
  } catch {
    // ignore channel closed or unsupported errors
  }
  try {
    window.dispatchEvent(new CustomEvent('rk:sync', { detail: payload }));
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(STORAGE_PULSE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
};

export const subscribeSync = (topics, handler) => {
  if (typeof window === 'undefined' || typeof handler !== 'function') {
    return () => {};
  }

  const topicSet = new Set(Array.isArray(topics) ? topics : [topics]);

  const handlePayload = (payload) => {
    if (!payload || !payload.topic) return;
    if (topicSet.has('*') || topicSet.has(payload.topic)) {
      handler(payload);
    }
  };

  const onChannelMsg = (e) => handlePayload(e?.data);
  const onCustom = (e) => handlePayload(e?.detail);
  const onStorage = (e) => {
    if (e.key === STORAGE_PULSE_KEY && e.newValue) {
      try {
        handlePayload(JSON.parse(e.newValue));
      } catch {
        // ignore invalid json
      }
    }
  };

  sharedChannel?.addEventListener('message', onChannelMsg);
  window.addEventListener('rk:sync', onCustom);
  window.addEventListener('storage', onStorage);

  return () => {
    sharedChannel?.removeEventListener('message', onChannelMsg);
    window.removeEventListener('rk:sync', onCustom);
    window.removeEventListener('storage', onStorage);
  };
};
