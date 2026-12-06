const KEY = 'replydesk.visitorId';

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}

function load(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && saved.length >= 8 && saved.length <= 64) return saved;
    const id = newId();
    localStorage.setItem(KEY, id);
    return id;
  } catch {
    return newId(); // storage blocked: per-page-load id
  }
}

export const visitorId: string = load();
