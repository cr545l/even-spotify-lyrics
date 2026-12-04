// Synced lyrics parsing, ported from DisplayPlusMusic (src/presenter/lyricsPresenter.ts, src/model/lyricsModel.ts)
// by Oliemanq, ISC License — see THIRD_PARTY_NOTICES.md. Reduced to line-level timing: the glasses update one
// line at a time, so word-level karaoke tags are parsed only to recover the line text and its end time.
export const INSTRUMENTAL = '~ ♪♪♪ ~';
// Enhanced (word-timed) lyrics only: a gap longer than this between a line's last word and the next line gets a filler.
const GAP_SECONDS = 3;

// Line text from an enhanced-LRC remainder such as `<00:12.00>Hello <00:12.50>world<00:13.10>`, plus the time the
// last word ends (a trailing tag with no text).
function parseWordTags(remainder) {
  const matches = [...remainder.matchAll(/<(\d+):(\d+(?:\.\d+)?)>/g)];
  if (!matches.length) return { text: remainder.trim() };
  const words = [];
  let end;
  matches.forEach((match, i) => {
    const from = match.index + match[0].length, to = i + 1 < matches.length ? matches[i + 1].index : remainder.length;
    const text = remainder.slice(from, to).trim();
    const time = parseInt(match[1], 10) * 60 + parseFloat(match[2]);
    if (text) words.push(text); else if (i === matches.length - 1) end = time;
  });
  return { text: words.join(' '), end };
}

// LRC text → [{ time, text }] sorted by time; empty lines and long pauses become an instrumental filler.
export function parseLrc(raw) {
  const lines = [];
  for (const row of (raw ?? '').split('\n')) {
    const match = row.match(/^\s*\[(\d+):(\d+(?:\.\d+)?)\](.*)/);
    if (!match) continue;
    const { text, end } = parseWordTags(match[3]);
    lines.push({ time: parseInt(match[1], 10) * 60 + parseFloat(match[2]), text: text || INSTRUMENTAL, end });
  }
  lines.sort((a, b) => a.time - b.time);
  if (lines.length && lines[0].time > 5) lines.unshift({ time: 0, text: INSTRUMENTAL });
  const result = [];
  lines.forEach((line, i) => {
    result.push({ time: line.time, text: line.text });
    const next = lines[i + 1];
    if (next && typeof line.end === 'number' && next.time - line.end > GAP_SECONDS) result.push({ time: line.end, text: INSTRUMENTAL });
  });
  return result;
}

// Index of the line playing at `seconds`, or -1 before the first line (binary search; lines are sorted).
export function activeLine(lines, seconds) {
  let low = 0, high = lines.length - 1, best = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].time <= seconds) { best = mid; low = mid + 1; } else high = mid - 1;
  }
  return best;
}

// Lyrics for a track: { synced: [{time,text}] } when timed, { plain: [text] } when only plain text exists, or null.
export function lyricsFrom(syncedText, plainText) {
  const synced = parseLrc(syncedText);
  if (synced.length) return { synced };
  const plain = (plainText ?? '').split('\n').map(line => line.trim()).filter(Boolean);
  return plain.length ? { plain } : null;
}

// Previous/current/next lines at `seconds`. Plain lyrics have no timing, so they advance in proportion to playback.
export function lyricWindow(lyrics, seconds, durationSeconds) {
  if (!lyrics) return null;
  if (lyrics.synced) {
    const at = activeLine(lyrics.synced, seconds), text = i => lyrics.synced[i]?.text ?? '';
    return { prev: at > 0 ? text(at - 1) : '', current: at >= 0 ? text(at) : '', next: text(at + 1) };
  }
  const lines = lyrics.plain;
  const at = durationSeconds > 0 ? Math.min(lines.length - 1, Math.floor(seconds / durationSeconds * lines.length)) : 0;
  return { prev: lines[at - 1] ?? '', current: lines[at] ?? '', next: lines[at + 1] ?? '' };
}

// Title for lyrics search: featured artists and edition notes rarely match the lyrics database entry exactly,
// e.g. "마음 단단히 먹어 (FEAT.에일리)" → "마음 단단히 먹어", "Song - 2011 Remaster" → "Song".
export function searchTitle(title) {
  return (title ?? '')
    .replace(/\s*[([][^)\]]*\b(feat|ft|with|prod)\b\.?[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+.*\b(remaster(ed)?|live|version|edit|mix)\b.*$/i, '')
    .trim();
}
// Best lrclib search result for a track: lyrics present, length within 3 s when known, synced first, then closest length.
export function pickLyrics(results, durationSeconds) {
  const usable = (Array.isArray(results) ? results : []).filter(item => (item.syncedLyrics || item.plainLyrics)
    && (!(durationSeconds > 0) || typeof item.duration !== 'number' || Math.abs(item.duration - durationSeconds) <= 3));
  const gap = item => (durationSeconds > 0 && typeof item.duration === 'number' ? Math.abs(item.duration - durationSeconds) : 0);
  usable.sort((a, b) => (Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics)) || gap(a) - gap(b));
  return usable[0] ?? null;
}
