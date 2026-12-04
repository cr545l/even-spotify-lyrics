import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lyricsFrom } from '../shared/lyrics.mjs';
import { CONTROLS_HINT, EXIT_HINT, formatTime, playerScreen, progressAt, progressBar } from '../shared/player.mjs';
import { PLAYER_UNITS } from '../shared/layout.mjs';

const now = 1000;
const track = { id: '1', title: '노래', artist: '가수', album: '', durationSeconds: 200, progressSeconds: 65, isPlaying: true, fetchedAt: now };

test('progress interpolates while playing, holds when paused, applies the sync offset and clamps', () => {
  const t = { ...track, progressSeconds: 10, durationSeconds: 100 };
  assert.equal(progressAt(t, 3000), 12); assert.equal(progressAt(t, 3000, 0.5), 12.5);
  assert.equal(progressAt({ ...t, isPlaying: false }, 9000), 10); assert.equal(progressAt(t, 1e9), 100);
  assert.equal(progressAt(null, 1), 0); assert.equal(progressAt(t, 1000, -20), 0);
  assert.equal(formatTime(125.9), '2:05');
  assert.equal(progressBar(50, 100, 10), '━━━━━─────');
  // Always the same length, whatever the time.
  for (const seconds of [0, 1, 33.3, 99, 100, 150]) assert.equal([...progressBar(seconds, 100)].length, 19);
});
test('screens before playback: setup, nothing playing, and an error all tell what to do and keep the exit hint', () => {
  const setup = playerScreen({ configured: false }, null, now);
  assert.equal(setup.title, 'Spotify 연결 안 됨'); assert.match(setup.current, /휴대폰/); assert.equal(setup.hint, EXIT_HINT);
  const idle = playerScreen({ configured: true, track: null }, null, now);
  assert.equal(idle.title, '재생 중인 곡 없음'); assert.match(idle.current, /재생하면/); assert.equal(idle.hint, EXIT_HINT);
  const failed = playerScreen({ configured: true, track: null, error: 'Spotify Premium 계정이 필요합니다' }, null, now);
  assert.equal(failed.title, '재생 정보를 받지 못함'); assert.equal(failed.current, 'Spotify Premium 계정이 필요합니다');
  assert.match(failed.next, /휴대폰/);
  for (const screen of [setup, idle, failed]) assert.deepEqual([screen.elapsed, screen.bar, screen.total], ['', '', '']);
});
test('playing screen: title, times, bar and the previous/current/next lyric lines', () => {
  const lyrics = lyricsFrom('[01:00.00]이전\n[01:04.00]지금 부르는 줄\n[01:10.00]다음', null);
  const screen = playerScreen({ configured: true, track }, lyrics, now, { units: PLAYER_UNITS });
  assert.equal(screen.title, '▶  노래 — 가수');
  assert.deepEqual([screen.elapsed, screen.total], ['1:05', '3:20']);
  assert.deepEqual([screen.prev, screen.current, screen.next], ['이전', '지금 부르는 줄', '다음']);
  assert.equal(screen.hint, CONTROLS_HINT);
  const paused = playerScreen({ configured: true, track: { ...track, isPlaying: false } }, null, now);
  assert.match(paused.title, /^일시정지/); assert.equal(paused.current, '가사 없음');
  assert.equal(playerScreen({ configured: true, track, lyricsLoading: true }, null, now).current, '가사를 찾는 중');
  // A failed playback command takes the title row for a moment.
  assert.equal(playerScreen({ configured: true, track, notice: '! 재생 중인 Spotify 기기가 없습니다' }, null, now).title, '! 재생 중인 Spotify 기기가 없습니다');
  const long = playerScreen({ configured: true, track }, lyricsFrom('[01:00.00]' + '아주 긴 가사 '.repeat(30), null), now, { units: 40 });
  assert.equal(long.current.split('\n').length, 2); assert.match(long.current, /…$/);
});
