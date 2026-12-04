import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CACHE_INDEX_KEY, CACHE_KEY_PREFIX, LyricsCache } from '../shared/lyrics-cache.mjs';

// localStorage stand-in; `quota` (total characters of keys and values) makes setItem throw like a full storage.
function storage(quota = Infinity) {
  const map = new Map();
  const used = () => [...map].reduce((sum, [k, v]) => sum + k.length + v.length, 0);
  return {
    map,
    getItem: key => map.get(key) ?? null,
    setItem(key, value) {
      const before = map.get(key);
      map.set(key, String(value));
      if (used() > quota) { if (before === undefined) map.delete(key); else map.set(key, before); throw new Error('QuotaExceededError'); }
    },
    removeItem: key => { map.delete(key); },
    key: i => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}
const lyrics = text => ({ synced: `[00:01.00]${text}`, plain: text });
const clock = () => { let t = 0; return () => ++t; };

test('found lyrics are kept per track and survive a new cache instance over the same storage', () => {
  const store = storage();
  const cache = new LyricsCache(store, { now: clock() });
  assert.equal(cache.get('track-a'), null);
  assert.ok(cache.set('track-a', lyrics('가')));
  assert.deepEqual(cache.get('track-a'), lyrics('가'));
  // The next app launch reads the same storage.
  const reopened = new LyricsCache(store);
  assert.deepEqual(reopened.get('track-a'), lyrics('가'));
  assert.deepEqual(reopened.stats(), { count: 1, chars: store.getItem(`${CACHE_KEY_PREFIX}track-a`).length });
  // Nothing to keep: no lyrics, blank lyrics, no id.
  assert.equal(cache.set('track-b', { synced: null, plain: null }), false);
  assert.equal(cache.set('track-b', { synced: '  ', plain: '\n' }), false);
  assert.equal(cache.set('', lyrics('x')), false);
  assert.equal(cache.stats().count, 1);
  // Only synced or only plain is fine.
  assert.ok(cache.set('track-c', { synced: null, plain: '평문' }));
  assert.deepEqual(cache.get('track-c'), { synced: null, plain: '평문' });
});
test('beyond the entry limit the longest-unused track goes first; a hit counts as a use', () => {
  const cache = new LyricsCache(storage(), { limits: { entries: 3, chars: 1e6 }, now: clock() });
  for (const id of ['a', 'b', 'c']) cache.set(id, lyrics(id));
  cache.get('a');
  cache.set('d', lyrics('d'));
  assert.equal(cache.get('b'), null);
  for (const id of ['a', 'c', 'd']) assert.ok(cache.get(id), id);
  assert.equal(cache.stats().count, 3);
  // Saving a track again replaces it instead of adding a copy.
  cache.set('a', lyrics('새 가사'));
  assert.equal(cache.stats().count, 3);
  assert.equal(cache.get('a').plain, '새 가사');
});
test('the character limit evicts old entries, and an entry bigger than the whole cache is refused', () => {
  const size = JSON.stringify({ synced: '[00:01.00]aaaa', plain: 'aaaa' }).length;
  const cache = new LyricsCache(storage(), { limits: { entries: 100, chars: size * 2 }, now: clock() });
  for (const id of ['a', 'b', 'c']) assert.ok(cache.set(id, lyrics(id.repeat(4))));
  assert.equal(cache.get('a'), null);
  assert.ok(cache.stats().chars <= size * 2);
  assert.equal(cache.set('huge', lyrics('x'.repeat(size * 3))), false);
  assert.equal(cache.stats().count, 2);
});
test('a full storage gives up older lyrics to make room, never the other data in it', () => {
  const store = storage(900);
  store.setItem('g2-lyrics-spotify', 'x'.repeat(300));
  const cache = new LyricsCache(store, { now: clock() });
  let kept = 0;
  for (let i = 0; i < 20; i++) if (cache.set(`t${i}`, lyrics(`곡${i}`.repeat(5)))) kept++;
  assert.equal(kept, 20);
  assert.ok(cache.get('t19'));
  assert.equal(cache.get('t0'), null);
  assert.equal(store.getItem('g2-lyrics-spotify').length, 300);
  // Index and entries agree after evictions.
  const indexed = JSON.parse(store.getItem(CACHE_INDEX_KEY)).map(e => e.id).sort();
  const stored = [...store.map.keys()].filter(k => k.startsWith(CACHE_KEY_PREFIX)).map(k => k.slice(CACHE_KEY_PREFIX.length)).sort();
  assert.deepEqual(indexed, stored);
  // No room at all: refused without throwing.
  assert.equal(new LyricsCache(storage(50)).set('t', lyrics('가사'.repeat(30))), false);
});
test('damaged data is dropped, entries the index lost are adopted, and clear removes everything', () => {
  const store = storage();
  store.setItem(CACHE_INDEX_KEY, '{broken');
  store.setItem(`${CACHE_KEY_PREFIX}orphan`, JSON.stringify(lyrics('고아')));
  store.setItem(`${CACHE_KEY_PREFIX}bad`, 'not json');
  store.setItem('g2-lyrics-spotify', '{}');
  const cache = new LyricsCache(store);
  assert.equal(cache.stats().count, 0);
  assert.deepEqual(cache.get('orphan'), lyrics('고아'));
  assert.equal(cache.stats().count, 1);
  assert.equal(cache.get('bad'), null);
  assert.equal(store.getItem(`${CACHE_KEY_PREFIX}bad`), null);
  cache.set('x', lyrics('x'));
  store.setItem(`${CACHE_KEY_PREFIX}lost`, JSON.stringify(lyrics('잃음')));
  cache.clear();
  assert.deepEqual([...store.map.keys()], ['g2-lyrics-spotify']);
  assert.deepEqual(cache.stats(), { count: 0, chars: 0 });
  cache.set('y', lyrics('y'));
  cache.remove('y');
  assert.equal(cache.get('y'), null);
  assert.equal(cache.stats().count, 0);
});
test('without a usable storage the cache still works for the session', () => {
  const cache = new LyricsCache(null);
  assert.ok(cache.set('a', lyrics('a')));
  assert.deepEqual(cache.get('a'), lyrics('a'));
});
