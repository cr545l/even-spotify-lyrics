// Lyrics found for a track are kept on the phone, so playing the same track again shows them at once, without asking
// lrclib (or Spotify for the English names) again. Only found lyrics are kept: "no lyrics" is looked up again next time,
// since lrclib gains lyrics over time.
// Layout in `storage` (localStorage): one key per track holding the raw LRC/plain text, plus an index of each entry's
// size and last use. The cache stays within `limits`, giving up the longest-unused tracks first, so it never crowds the
// settings out of the same storage; when the storage is full anyway, it gives up more and retries.
// The cache is not mirrored to the Even app's storage, so a package update empties it.
export const CACHE_KEY_PREFIX = 'g2-lyrics-cache:';
export const CACHE_INDEX_KEY = 'g2-lyrics-cache-index';
// About 2 MB of UTF-16 text; localStorage allows about 5 MB per origin.
export const CACHE_LIMITS = { entries: 300, chars: 1_000_000 };

const text = value => (typeof value === 'string' && value.trim() ? value : null);
// Used when localStorage is unavailable: the cache then lasts for the session.
function memoryStorage() {
  const map = new Map();
  return {
    getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, String(value)); }, removeItem: key => { map.delete(key); },
    key: i => [...map.keys()][i] ?? null, get length() { return map.size; },
  };
}

export class LyricsCache {
  constructor(storage, { limits = CACHE_LIMITS, now = Date.now } = {}) {
    this.storage = storage ?? memoryStorage(); this.limits = limits; this.now = now;
    // [{ id, size, usedAt }], least recently used first; read from storage on first use.
    this.entries = null;
  }
  index() {
    if (this.entries) return this.entries;
    let entries = [];
    try {
      const parsed = JSON.parse(this.storage.getItem(CACHE_INDEX_KEY) || '[]');
      if (Array.isArray(parsed)) {
        const seen = new Set();
        entries = parsed.filter(e => e && typeof e.id === 'string' && Number.isFinite(e.size) && Number.isFinite(e.usedAt) && !seen.has(e.id) && seen.add(e.id));
      }
    } catch { /* A damaged index starts empty; clear() still finds entries it lost. */ }
    this.entries = entries.sort((a, b) => a.usedAt - b.usedAt);
    return this.entries;
  }
  saveIndex() { this.storage.setItem(CACHE_INDEX_KEY, JSON.stringify(this.index())); }
  stats() { const entries = this.index(); return { count: entries.length, chars: entries.reduce((sum, e) => sum + e.size, 0) }; }
  // { synced, plain } raw texts for a track, or null. A hit becomes the most recently used entry.
  get(id) {
    if (!id) return null;
    let raw = null;
    try { raw = this.storage.getItem(CACHE_KEY_PREFIX + id); } catch { return null; }
    let entry = null;
    try {
      const data = JSON.parse(raw ?? 'null');
      if (data && (text(data.synced) || text(data.plain))) entry = { synced: text(data.synced), plain: text(data.plain) };
    } catch { /* Damaged entry: dropped below. */ }
    const entries = this.index(), at = entries.findIndex(e => e.id === id);
    if (!entry) { if (raw !== null || at >= 0) this.remove(id); return null; }
    // An entry the index lost is adopted again.
    const [item] = at >= 0 ? entries.splice(at, 1) : [{ id, size: raw.length }];
    entries.push({ ...item, usedAt: this.now() });
    try { this.saveIndex(); } catch { /* The order only guides eviction. */ }
    return entry;
  }
  // Keeps lyrics for a track; false when there was nothing to keep or no room even after giving up older entries.
  set(id, { synced, plain } = {}) {
    if (!id || (!text(synced) && !text(plain))) return false;
    const value = JSON.stringify({ synced: text(synced), plain: text(plain) });
    if (value.length > this.limits.chars) return false;
    const entries = this.index();
    this.drop(id);
    while (entries.length && (entries.length + 1 > this.limits.entries || this.stats().chars + value.length > this.limits.chars)) this.evictOldest();
    for (;;) {
      try { this.storage.setItem(CACHE_KEY_PREFIX + id, value); break; }
      catch {
        if (!entries.length) { try { this.saveIndex(); } catch { /* Nothing more to free. */ } return false; }
        this.evictOldest();
      }
    }
    entries.push({ id, size: value.length, usedAt: this.now() });
    for (;;) {
      try { this.saveIndex(); return true; }
      catch {
        // Even the index does not fit: give up older entries, and finally this one too.
        if (entries.length <= 1) { this.drop(id); try { this.saveIndex(); } catch { /* Empty index. */ } return false; }
        this.evictOldest();
      }
    }
  }
  remove(id) {
    this.drop(id);
    try { this.saveIndex(); } catch { /* Removed from memory; the stale index entry is dropped on its next read. */ }
  }
  clear() {
    const keys = new Set(this.index().map(e => CACHE_KEY_PREFIX + e.id));
    // Entries the index lost are found by their key prefix.
    try { for (let i = 0; i < this.storage.length; i++) { const key = this.storage.key(i); if (key?.startsWith(CACHE_KEY_PREFIX)) keys.add(key); } } catch { /* Index entries only. */ }
    for (const key of keys) { try { this.storage.removeItem(key); } catch { /* Already gone. */ } }
    try { this.storage.removeItem(CACHE_INDEX_KEY); } catch { /* Nothing to remove. */ }
    this.entries = [];
  }
  drop(id) {
    const entries = this.index(), at = entries.findIndex(e => e.id === id);
    if (at >= 0) entries.splice(at, 1);
    try { this.storage.removeItem(CACHE_KEY_PREFIX + id); } catch { /* Already gone. */ }
  }
  evictOldest() {
    const [oldest] = this.index().splice(0, 1);
    if (oldest) { try { this.storage.removeItem(CACHE_KEY_PREFIX + oldest.id); } catch { /* Already gone. */ } }
  }
}
