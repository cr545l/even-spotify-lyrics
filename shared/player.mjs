// Now-playing state and the text the glasses show for it. Spotify reports a snapshot; progress is interpolated locally
// between polls, as DisplayPlusMusic does (by Oliemanq, ISC License — see THIRD_PARTY_NOTICES.md).
import { fitLine, fitLines } from './display.mjs';
import { lyricWindow } from './lyrics.mjs';

// The player is the app's only page, so a double tap always asks to exit (see gestures.mjs).
export const CONTROLS_HINT = '탭: 재생/일시정지 · ▲▼ 이전/다음 곡 · 두 번 탭: 종료';
export const EXIT_HINT = '두 번 탭: 종료';

// track: { id, title, artist, album, durationSeconds, progressSeconds, isPlaying, fetchedAt }
export function progressAt(track, now, offsetSeconds = 0) {
  if (!track) return 0;
  const elapsed = track.isPlaying ? Math.max(0, (now - track.fetchedAt) / 1000) : 0;
  const seconds = track.progressSeconds + elapsed + offsetSeconds;
  return Math.max(0, track.durationSeconds > 0 ? Math.min(track.durationSeconds, seconds) : seconds);
}
export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
// "━━━━━━────────"; ━ and ─ are in the firmware font. `cells` is the bar length in characters. The bar is always the
// same number of characters, and the times sit in their own containers, so the proportional font cannot shift it.
export function progressBar(seconds, durationSeconds, cells = 19) {
  const ratio = durationSeconds > 0 ? Math.max(0, Math.min(1, seconds / durationSeconds)) : 0;
  const done = Math.round(ratio * cells);
  return `${'━'.repeat(done)}${'─'.repeat(cells - done)}`;
}
// Without a track the framed middle box carries the message, so the screen does not look empty.
const idle = (title, current, next = '') => ({ title, elapsed: '', bar: '', total: '', prev: '', current, next, hint: EXIT_HINT });
// Player screen texts. `player`: { configured, track, error, offsetSeconds, lyricsLoading?, notice? }; `lyrics` from
// lyrics.mjs lyricsFrom. A notice (a playback command that failed) takes the title row for a moment.
export function playerScreen(player, lyrics, now, { units = 64, cells = 19 } = {}) {
  if (!player?.configured) return idle('Spotify 연결 안 됨', fitLines('휴대폰 앱의 Spotify 항목에서 연결 정보를 입력하세요', units, 2));
  if (!player.track) {
    return player.error ? idle('재생 정보를 받지 못함', fitLines(player.error, units, 2), fitLine('휴대폰 앱에서 연결 상태를 확인하세요', units))
      : idle('재생 중인 곡 없음', fitLines('Spotify에서 곡을 재생하면 가사를 표시합니다', units, 2));
  }
  const track = player.track, seconds = progressAt(track, now, player.offsetSeconds);
  const window = lyricWindow(lyrics, seconds, track.durationSeconds);
  const line = text => fitLine(text ?? '', units);
  return {
    title: fitLine(player.notice || `${track.isPlaying ? '▶' : '일시정지'}  ${track.title} — ${track.artist}`, units),
    elapsed: formatTime(seconds), bar: progressBar(seconds, track.durationSeconds, cells), total: formatTime(track.durationSeconds),
    prev: line(window?.prev),
    // The current line may use two lines; longer lines end in ….
    current: window ? fitLines(window.current, units, 2) : player.lyricsLoading ? '가사를 찾는 중' : '가사 없음',
    next: line(window?.next),
    hint: CONTROLS_HINT,
  };
}
