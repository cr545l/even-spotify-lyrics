// Spotify now playing, playback control and lyrics lookup. Taken from eveng2-hecaton's music feature (src/music.ts),
// which follows DisplayPlusMusic (by Oliemanq, ISC License — see THIRD_PARTY_NOTICES.md), rewritten on plain fetch.
// Navidrome support stays in eveng2-hecaton: this app talks only to Spotify and lrclib.net (app.json whitelist).
import { LyricsCache } from '../shared/lyrics-cache.mjs';
import { lyricsFrom, pickLyrics, searchTitle } from '../shared/lyrics.mjs';
import { progressAt } from '../shared/player.mjs';
import { SETTINGS_KEY, persist, unpersist } from './storage';

export type Track = { id: string; title: string; artist: string; album: string; durationSeconds: number; progressSeconds: number; isPlaying: boolean; fetchedAt: number };
export type SpotifySettings = {
  clientId: string; clientSecret: string; refreshToken: string;
  // Manual sync offset for lyrics/progress (e.g. Bluetooth delay), as in DisplayPlusMusic.
  offsetMs: number;
};
export type PlaybackAction = 'toggle' | 'next' | 'previous';
type Lyrics = ReturnType<typeof lyricsFrom>;
// Raw texts as lrclib returns them; this is what the cache keeps.
type LyricsText = { synced: string | null; plain: string | null };
// Where the current track's lyrics came from: the phone's cache, or lrclib (`saved`: kept in the cache for next time).
export type LyricsSource = { from: 'cache' } | { from: 'lrclib'; saved: boolean } | null;
const EMPTY: SpotifySettings = { clientId: '', clientSecret: '', refreshToken: '', offsetMs: 0 };
export const OFFSET_LIMIT_MS = 10000;
// Polling backs off on consecutive failures (a revoked token, no network) instead of hammering Spotify every second.
const MAX_BACKOFF_MS = 30000;
// A failed playback command is shown on the glasses title row this long.
const NOTICE_MS = 3000;
// Lyrics lookups that fail (network, not "no lyrics") are retried a few times for the same track.
const LYRICS_RETRY_MS = 10000, LYRICS_ATTEMPTS = 3;

export function readSettings(raw: string | null): SpotifySettings {
  try {
    const data = JSON.parse(raw || '{}');
    const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
    const offset = Math.round(Number(data.offsetMs));
    return { clientId: text(data.clientId), clientSecret: text(data.clientSecret), refreshToken: text(data.refreshToken),
      offsetMs: Number.isFinite(offset) ? Math.max(-OFFSET_LIMIT_MS, Math.min(OFFSET_LIMIT_MS, offset)) : 0 };
  } catch { return { ...EMPTY }; }
}

class SpotifyError extends Error {
  constructor(message: string, readonly retryAfterMs = 0) { super(message); }
}
// Common Web API statuses as messages the user can act on. 403 is what a Development Mode app gets when its owner has
// no Premium subscription (Spotify policy since February 2026), and what playback control gets on a free account.
function apiError(status: number, retryAfter: string | null) {
  switch (status) {
    case 401: return new SpotifyError('Spotify 인증이 만료되었습니다');
    case 403: return new SpotifyError('Spotify Premium 계정이 필요합니다');
    case 404: return new SpotifyError('재생 중인 Spotify 기기가 없습니다');
    case 429: return new SpotifyError('요청이 많아 잠시 기다립니다', Math.max(1, Number(retryAfter) || 5) * 1000);
    default: return new SpotifyError(`Spotify 요청 실패 (${status})`);
  }
}
function tokenError(code: string | undefined, status: number) {
  if (code === 'invalid_grant') return new SpotifyError('Refresh Token이 만료되었거나 올바르지 않습니다');
  if (code === 'invalid_client') return new SpotifyError('Client ID 또는 Client Secret이 올바르지 않습니다');
  return new SpotifyError(`Spotify 인증 실패 (${code ?? status})`);
}
function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}
function describe(error: unknown) {
  if (error instanceof SpotifyError) return error.message;
  // fetch rejects with a TypeError when the request never reached the server.
  if (error instanceof TypeError) return '네트워크에 연결할 수 없습니다';
  return error instanceof Error ? error.message : String(error);
}

export class SpotifyPlayer {
  settings: SpotifySettings;
  track: Track | null = null;
  lyrics: Lyrics = null;
  lyricsLoading = false;
  lyricsSource: LyricsSource = null;
  error = '';
  private cache = new LyricsCache(browserStorage());
  private notice = '';
  private noticeUntil = 0;
  private lyricsFor = '';
  private lyricsAttempts = 0;
  private lyricsRetryAt = 0;
  private accessToken = '';
  private tokenExpires = 0;
  private tokenRequest: Promise<string> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private polling = false;
  // Each start() gets its own loop; a poll still in flight when the loop stops cannot schedule another tick.
  private loop = 0;
  private busy = false;
  private failures = 0;
  private retryAt = 0;
  // Bumped when the credentials change, so a request started with the old ones cannot overwrite the new state.
  private generation = 0;

  constructor(private changed: () => void) {
    let raw: string | null = null;
    try { raw = localStorage.getItem(SETTINGS_KEY); } catch { /* Not configured. */ }
    this.settings = readSettings(raw);
  }
  get configured() { const s = this.settings; return Boolean(s.clientId && s.clientSecret && s.refreshToken); }
  // Snapshot for the glasses texts (shared/player.mjs).
  view() {
    return { configured: this.configured, track: this.track, error: this.error, offsetSeconds: this.settings.offsetMs / 1000,
      lyricsLoading: this.lyricsLoading, notice: Date.now() < this.noticeUntil ? this.notice : '' };
  }
  // New credentials start over: token, track and lyrics belong to the old account.
  save(settings: SpotifySettings) {
    persist(SETTINGS_KEY, JSON.stringify(settings));
    this.reset(settings);
  }
  forget() {
    unpersist(SETTINGS_KEY);
    this.reset({ ...EMPTY });
  }
  // The offset only shifts the display; it keeps the token, the track and its lyrics.
  setOffset(offsetMs: number) {
    this.settings = { ...this.settings, offsetMs: Math.max(-OFFSET_LIMIT_MS, Math.min(OFFSET_LIMIT_MS, Math.round(offsetMs))) };
    persist(SETTINGS_KEY, JSON.stringify(this.settings));
    this.changed();
  }
  // The lyrics cache belongs to tracks, not to an account, so new credentials keep it.
  cacheStats() { return this.cache.stats(); }
  clearLyricsCache() { this.cache.clear(); this.changed(); }
  // Drops the current track's kept lyrics and looks them up again (lyrics matched wrongly, or updated on lrclib).
  refetchLyrics() {
    const track = this.track;
    if (!track || this.lyricsLoading) return;
    this.cache.remove(track.id);
    this.lyricsFor = '';
    void this.loadLyrics(track);
  }
  private reset(settings: SpotifySettings) {
    this.generation++;
    this.settings = settings; this.track = null; this.lyrics = null; this.lyricsLoading = false; this.lyricsSource = null; this.lyricsFor = ''; this.error = '';
    this.accessToken = ''; this.tokenExpires = 0; this.tokenRequest = null; this.failures = 0; this.retryAt = 0; this.noticeUntil = 0;
    this.changed();
    if (this.polling) { this.stop(); this.start(); }
  }
  get active() { return this.polling; }
  start(intervalMs = 1000) {
    if (this.polling) return;
    this.polling = true;
    const loop = ++this.loop;
    const tick = async () => {
      await this.poll();
      if (!this.polling || loop !== this.loop) return;
      const delay = this.failures ? Math.min(MAX_BACKOFF_MS, intervalMs * 2 ** this.failures) : intervalMs;
      this.timer = setTimeout(tick, Math.max(delay, this.retryAt - Date.now()));
    };
    void tick();
  }
  stop() { this.polling = false; this.loop++; clearTimeout(this.timer); }
  async poll() {
    if (!this.configured || this.busy || Date.now() < this.retryAt) return;
    this.busy = true;
    const generation = this.generation;
    try {
      const track = await this.currentTrack();
      if (generation !== this.generation) return;
      this.track = track; this.error = ''; this.failures = 0;
      if (track && this.wantsLyrics(track)) void this.loadLyrics(track);
    } catch (error) {
      if (generation !== this.generation) return;
      this.failures++;
      if (error instanceof SpotifyError && error.retryAfterMs) this.retryAt = Date.now() + error.retryAfterMs;
      this.error = describe(error);
    } finally {
      this.busy = false;
      if (generation === this.generation) this.changed();
    }
  }
  async control(action: PlaybackAction) {
    if (!this.configured || !this.track) return;
    const generation = this.generation;
    const playing = this.track.isPlaying;
    // Show the toggle at once; the poll that follows the command confirms or corrects it.
    if (action === 'toggle') {
      const now = Date.now();
      this.track = { ...this.track, isPlaying: !playing, progressSeconds: progressAt(this.track, now), fetchedAt: now };
      this.changed();
    }
    try {
      const path = action === 'toggle' ? (playing ? 'pause' : 'play') : action;
      await this.spotify(`me/player/${path}`, { method: action === 'toggle' ? 'PUT' : 'POST' });
    } catch (error) {
      if (generation !== this.generation) return;
      this.notice = `! ${describe(error)}`; this.noticeUntil = Date.now() + NOTICE_MS; this.changed();
    }
    setTimeout(() => { if (generation === this.generation) void this.poll(); }, 400);
  }

  private spotifyToken() {
    if (this.accessToken && Date.now() < this.tokenExpires - 30000) return Promise.resolve(this.accessToken);
    // Polls and playback commands share one refresh.
    this.tokenRequest ??= this.refreshToken().finally(() => { this.tokenRequest = null; });
    return this.tokenRequest;
  }
  private async refreshToken() {
    const generation = this.generation;
    const s = this.settings;
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${btoa(`${s.clientId}:${s.clientSecret}`)}` },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: s.refreshToken }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.access_token) throw tokenError(data.error, response.status);
    if (generation !== this.generation) throw new SpotifyError('연결 정보가 바뀌었습니다');
    this.accessToken = data.access_token; this.tokenExpires = Date.now() + (data.expires_in ?? 3600) * 1000;
    // Spotify may rotate the refresh token; keep the new one.
    if (data.refresh_token && data.refresh_token !== s.refreshToken) {
      this.settings = { ...this.settings, refreshToken: data.refresh_token };
      try { persist(SETTINGS_KEY, JSON.stringify(this.settings)); } catch { /* The new token still works for this session. */ }
    }
    return this.accessToken;
  }
  private async spotify(path: string, init: RequestInit = {}) {
    const headers = { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${await this.spotifyToken()}` };
    const response = await fetch(`https://api.spotify.com/v1/${path}`, { ...init, headers });
    if (response.status === 401) this.accessToken = '';
    if (!response.ok) throw apiError(response.status, response.headers.get('Retry-After'));
    return response;
  }
  private async currentTrack(): Promise<Track | null> {
    const response = await this.spotify('me/player');
    // 204: no active device. An ad or an episode comes without an item.
    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);
    const item = data?.item;
    if (!item) return null;
    return {
      id: item.id ?? item.uri ?? item.name, title: item.name ?? '',
      // Episodes have a show instead of artists.
      artist: item.artists?.map((artist: { name: string }) => artist.name).join(', ') ?? item.show?.name ?? '',
      album: item.album?.name ?? '', durationSeconds: (item.duration_ms ?? 0) / 1000,
      progressSeconds: (data.progress_ms ?? 0) / 1000, isPlaying: Boolean(data.is_playing), fetchedAt: Date.now(),
    };
  }

  private wantsLyrics(track: Track) {
    if (track.id !== this.lyricsFor) return true;
    // A failed lookup for the same track is retried later, a few times.
    return this.lyricsRetryAt > 0 && !this.lyricsLoading && this.lyricsAttempts < LYRICS_ATTEMPTS && Date.now() >= this.lyricsRetryAt;
  }
  private async loadLyrics(track: Track) {
    const generation = this.generation;
    if (track.id !== this.lyricsFor) { this.lyricsFor = track.id; this.lyricsAttempts = 0; this.lyricsRetryAt = 0; }
    // Lyrics this track was played with before come from the cache, synchronously, so they show with the first poll.
    const kept = this.cache.get(track.id);
    const keptLyrics = kept && lyricsFrom(kept.synced, kept.plain);
    if (keptLyrics) {
      this.lyrics = keptLyrics; this.lyricsSource = { from: 'cache' }; this.lyricsLoading = false; this.lyricsRetryAt = 0;
      this.changed();
      return;
    }
    this.lyricsAttempts++;
    this.lyrics = null; this.lyricsSource = null; this.lyricsLoading = true; this.changed();
    let found: LyricsText | null = null, failed = false;
    try { found = await this.lrclib(track); } catch { failed = true; }
    if (generation !== this.generation || this.lyricsFor !== track.id) return;
    const lyrics = found && lyricsFrom(found.synced, found.plain);
    this.lyrics = lyrics; this.lyricsLoading = false;
    // Found lyrics are kept for the next play of this track; "no lyrics" is looked up again next time.
    this.lyricsSource = lyrics ? { from: 'lrclib', saved: this.cache.set(track.id, found!) } : null;
    // Only a failed lookup is retried now; "no lyrics" is an answer.
    this.lyricsRetryAt = failed ? Date.now() + LYRICS_RETRY_MS : 0;
    this.changed();
  }
  // lrclib.net lookups, stopping at the first hit: exact match, then search without "(feat. …)" and edition notes by
  // title + artist and as free text. Korean releases are often filed there under their English names only
  // (e.g. "마음 단단히 먹어 (FEAT.에일리)" / MC몽 is "Be Strong (Feat. Ailee)" / MC Mong), so the same searches are
  // retried with the track's English metadata from Spotify.
  private async lrclib(track: Track): Promise<LyricsText | null> {
    const texts = (item: { syncedLyrics?: string | null; plainLyrics?: string | null }): LyricsText => ({ synced: item.syncedLyrics ?? null, plain: item.plainLyrics ?? null });
    const api = async (path: string, params: Record<string, string>) => {
      const response = await fetch(`https://lrclib.net/api/${path}?${new URLSearchParams(params)}`);
      // 404 is lrclib's "not found"; any other failure is a lookup error worth retrying.
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`lrclib ${response.status}`);
      return response.json();
    };
    const firstArtist = (artist: string) => artist.split(', ')[0] ?? artist;
    const exact = await api('get', { track_name: track.title, artist_name: firstArtist(track.artist),
      ...(track.album ? { album_name: track.album } : {}), ...(track.durationSeconds ? { duration: String(Math.round(track.durationSeconds)) } : {}) });
    if (exact && (exact.syncedLyrics || exact.plainLyrics)) return texts(exact);
    const search = async (title: string, artist: string) => {
      const queries: Record<string, string>[] = [{ track_name: searchTitle(title), artist_name: firstArtist(artist) }, { q: `${searchTitle(title)} ${firstArtist(artist)}` }];
      for (const params of queries) {
        const hit = pickLyrics(await api('search', params), track.durationSeconds);
        if (hit) return texts(hit);
      }
      return null;
    };
    const found = await search(track.title, track.artist);
    if (found || !/^[A-Za-z0-9]{22}$/.test(track.id)) return found;
    // The English names are a second chance only; a failure there leaves the track without lyrics.
    let english: { name?: string; artists?: { name: string }[] } | null = null;
    try { english = await (await this.spotify(`tracks/${track.id}`, { headers: { 'Accept-Language': 'en' } })).json(); } catch { return null; }
    const title = english?.name ?? '', artist = english?.artists?.map(item => item.name).join(', ') ?? '';
    return title && (title !== track.title || artist !== track.artist) ? search(title, artist) : null;
  }
}
