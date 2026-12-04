import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrapLines } from '../shared/display.mjs';
import { lyricsFrom } from '../shared/lyrics.mjs';
import { CONTROLS_HINT, EXIT_HINT, playerScreen } from '../shared/player.mjs';
import { CONTAINER_LIMIT, H, PLAYER_UNITS, TEXT_LIMIT, W, playerLayout } from '../shared/layout.mjs';

const track = { id: '1', title: '아주 긴 제목 '.repeat(10), artist: '가수', album: '', durationSeconds: 7260, progressSeconds: 7199, isPlaying: true, fetchedAt: 0 };
const screens = [
  playerScreen({ configured: false }, null, 0, { units: PLAYER_UNITS }),
  playerScreen({ configured: true, track: null, error: '오류 '.repeat(40) }, null, 0, { units: PLAYER_UNITS }),
  playerScreen({ configured: true, track }, lyricsFrom(`[00:00.00]${'긴 가사 '.repeat(40)}`, null), 0, { units: PLAYER_UNITS }),
];

test('the page stays within the Even Hub SDK limits: 8 text containers, 12 in all, one input container', () => {
  for (const screen of screens) {
    const layout = playerLayout(screen);
    assert.ok(layout.length <= TEXT_LIMIT && layout.length <= CONTAINER_LIMIT, `${layout.length} containers`);
    assert.equal(layout.filter(c => c.capture).length, 1);
    assert.equal(new Set(layout.map(c => c.id)).size, layout.length);
    assert.ok(layout.every(c => c.id > 0 && c.name.length > 0 && c.content.length > 0));
  }
});
test('containers sit on the 576×288 screen and hold their lines without overflowing', () => {
  for (const c of playerLayout(screens[2])) {
    assert.ok(c.x >= 0 && c.x + c.width <= W && c.y >= 0 && c.y + c.height <= H, c.name);
    // Inner height above one ~27px line (two for the current lyric): an overflowing container scrolls and keeps swipes.
    assert.ok(c.height - 2 * (c.padding + c.border) >= (c.name === 'player-current' ? 54 : 32), c.name);
  }
  for (const screen of screens) {
    for (const c of playerLayout(screen)) {
      if (['player-elapsed', 'player-bar', 'player-total'].includes(c.name)) continue;
      assert.ok(wrapLines(c.content, PLAYER_UNITS).length <= (c.name === 'player-current' ? 2 : 1), `${c.name}: ${c.content}`);
    }
  }
  // The input container's hints are single lines.
  for (const hint of [CONTROLS_HINT, EXIT_HINT]) assert.equal(wrapLines(hint, PLAYER_UNITS).length, 1, hint);
});
test('progress updates change only text, never geometry, so playback costs text upgrades and no page rebuild', () => {
  const at = seconds => playerLayout(playerScreen({ configured: true, track: { ...track, progressSeconds: seconds } }, null, 0));
  const shape = layout => JSON.stringify(layout.map(({ content, ...rest }) => rest));
  assert.equal(shape(at(68)), shape(at(71)));
  assert.equal(shape(at(68)), shape(playerLayout(screens[0])));
  const box = (layout, name) => layout.find(c => c.name === name);
  const layout = at(68);
  assert.ok(box(layout, 'player-elapsed').x + box(layout, 'player-elapsed').width <= box(layout, 'player-bar').x);
  assert.ok(box(layout, 'player-bar').x + box(layout, 'player-bar').width <= box(layout, 'player-total').x);
});
