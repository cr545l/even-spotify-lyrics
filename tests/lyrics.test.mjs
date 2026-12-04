import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INSTRUMENTAL, activeLine, lyricWindow, lyricsFrom, parseLrc, pickLyrics, searchTitle } from '../shared/lyrics.mjs';

test('LRC parsing keeps line timing, word tags collapse to text, long gaps and late starts get fillers', () => {
  const lines = parseLrc('[00:12.00]첫 줄\n[00:15.50]\n[00:16.00]<00:16.00>단어 <00:16.50>단위<00:17.00>\n[00:25.00]다음\nnot lyrics');
  assert.deepEqual(lines.map(l => [l.time, l.text]), [
    [0, INSTRUMENTAL], [12, '첫 줄'], [15.5, INSTRUMENTAL], [16, '단어 단위'], [17, INSTRUMENTAL], [25, '다음'],
  ]);
  assert.equal(activeLine(lines, 11.9), 0); assert.equal(activeLine(lines, 12), 1); assert.equal(activeLine(lines, 99), 5);
  assert.equal(activeLine([{ time: 3, text: 'a' }], 1), -1);
});
test('lyric window: synced lines by time, plain lyrics in proportion to playback, none when missing', () => {
  const synced = lyricsFrom('[00:01.00]a\n[00:02.00]b\n[00:03.00]c', null);
  assert.deepEqual(lyricWindow(synced, 2.5, 10), { prev: 'a', current: 'b', next: 'c' });
  assert.deepEqual(lyricWindow(synced, 0.5, 10), { prev: '', current: '', next: 'a' });
  const plain = lyricsFrom(null, '하나\n\n둘\n셋\n넷');
  assert.deepEqual(plain, { plain: ['하나', '둘', '셋', '넷'] });
  assert.deepEqual(lyricWindow(plain, 50, 100), { prev: '둘', current: '셋', next: '넷' });
  assert.equal(lyricsFrom('', '  '), null); assert.equal(lyricWindow(null, 1, 1), null);
});
test('lyrics search drops featuring and edition notes and picks a synced result of the right length', () => {
  assert.equal(searchTitle('마음 단단히 먹어 (FEAT.에일리)'), '마음 단단히 먹어');
  assert.equal(searchTitle('Be Strong (Feat. Ailee)'), 'Be Strong');
  assert.equal(searchTitle('Song - 2011 Remaster'), 'Song');
  assert.equal(searchTitle('Hello (with Friend) [Prod. X]'), 'Hello');
  assert.equal(searchTitle('Plain (Live)'), 'Plain (Live)');
  const results = [
    { trackName: 'other', duration: 300, syncedLyrics: '[00:01.00]x' },
    { trackName: 'plain', duration: 224, plainLyrics: 'p' },
    { trackName: 'far', duration: 229, syncedLyrics: '[00:01.00]y' },
    { trackName: 'Be Strong (Feat. Ailee)', duration: 224.0, syncedLyrics: '[00:01.00]z' },
    { trackName: 'empty', duration: 224 },
  ];
  assert.equal(pickLyrics(results, 224.4).trackName, 'Be Strong (Feat. Ailee)');
  assert.equal(pickLyrics(results.slice(1, 3), 224.4).trackName, 'plain');
  assert.equal(pickLyrics([], 224), null); assert.equal(pickLyrics(null, 224), null);
  assert.equal(pickLyrics([{ duration: 10, syncedLyrics: 'a' }], 0).duration, 10);
  // An error body from lrclib (an object, not a list) means no result rather than a crash.
  assert.equal(pickLyrics({ code: 400, message: 'bad request' }, 224), null);
});
