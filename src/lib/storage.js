// Storage adapter. The app only talks to `storage.load()` and `storage.save(state)`,
// both async, so a server-backed adapter can replace this one later without touching the UI.

// Never rename this key: saved grades live under it and must survive site updates.
const KEY = 'gpa-calculator:v1';

export const localStorageAdapter = {
  async load() {
    try {
      navigator.storage?.persist?.().catch(() => {});
    } catch { /* not supported */ }
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      // Unreadable data: keep a copy before the app saves over it.
      try { if (raw) localStorage.setItem(`${KEY}:backup-${Date.now()}`, raw); } catch { /* ignore */ }
      return null;
    }
  },
  async save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* storage full or blocked: keep working in memory */
    }
  },
};

// Example of the future server adapter:
// export const apiAdapter = {
//   async load() { const r = await fetch('/api/state'); return r.ok ? r.json() : null; },
//   async save(state) { await fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) }); },
// };

export const storage = localStorageAdapter;
