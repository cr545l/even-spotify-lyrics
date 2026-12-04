import { CreateStartUpPageContainer, OsEventTypeList, RebuildPageContainer, TextContainerProperty, TextContainerUpgrade,
  waitForEvenAppBridge, type EvenAppBridge, type EvenHubEvent } from '@evenrealities/even_hub_sdk';
import { playerGesture } from '../shared/gestures.mjs';
import { PLAYER_UNITS, playerLayout } from '../shared/layout.mjs';
import { CACHE_LIMITS } from '../shared/lyrics-cache.mjs';
import { lyricWindow } from '../shared/lyrics.mjs';
import { formatTime, playerScreen, progressAt } from '../shared/player.mjs';
import { OFFSET_LIMIT_MS, SpotifyPlayer, type SpotifySettings } from './spotify';
import { attachStorage } from './storage';
import './style.css';

const back = '<button class="back" type="button" data-back aria-label="뒤로">‹</button>';
document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <main>
  <div class="page" id="page-home">
    <section class="hero" aria-live="polite">
      <p class="hero-status" id="now-status">Spotify 연결 전</p>
      <p class="hero-title" id="now-title">—</p>
      <p class="hero-artist" id="now-artist"></p>
      <p class="hero-time" id="now-time"></p>
      <p class="hero-lyric" id="now-lyric"></p>
    </section>
    <p class="group">연결</p>
    <div class="list">
      <button class="row" type="button" data-open="spotify"><span>Spotify</span><span class="value" id="spotify-summary"></span></button>
      <button class="row" type="button" data-open="glasses"><span>G2 안경</span><span class="value" id="glasses" role="status">G2 연결 전</span></button>
    </div>
    <p class="group">가사</p>
    <div class="list">
      <button class="row" type="button" data-open="sync"><span>가사 싱크 보정</span><span class="value" id="sync-summary"></span></button>
      <button class="row" type="button" data-open="cache"><span>가사 캐시</span><span class="value" id="cache-summary"></span></button>
    </div>
    <p class="group">안경 조작</p>
    <div class="list guide">
      <div class="guide-row"><span>탭</span><span>재생 / 일시정지</span></div>
      <div class="guide-row"><span>위 / 아래</span><span>이전 곡 / 다음 곡</span></div>
      <div class="guide-row"><span>두 번 탭</span><span>앱 종료 확인 (취소하면 그대로 표시)</span></div>
    </div>
    <p class="hint">재생 정보와 재생 제어는 Spotify Web API, 가사는 lrclib.net에서 가져옵니다. Spotify 앱에 보이는 가사(Musixmatch)는 공개 API가 없어 사용하지 않습니다.</p>
  </div>
  <div class="page" id="page-spotify" hidden>
    <header class="bar">${back}<h1>Spotify</h1></header>
    <section><h2>연결 방법</h2>
      <ol class="steps">
        <li>PC 브라우저에서 <code>https://developer.spotify.com/dashboard</code>를 열고 <b>Create app</b>으로 앱을 만듭니다. 사용할 API는 <b>Web API</b>를 선택합니다.</li>
        <li>앱 설정의 <b>Redirect URIs</b>에 <code>http://127.0.0.1:8765/callback</code>을 추가하고 저장합니다.</li>
        <li>앱 설정에서 <b>Client ID</b>와 <b>Client secret</b>을 확인합니다.</li>
        <li>Refresh Token을 받는 스크립트는 이 앱의 프로젝트에 들어 있습니다. PC에 Node.js(18 이상)를 설치하고, <code>https://github.com/cr545l/even-spotify-lyrics</code>에서 프로젝트를 받습니다. <b>Code → Download ZIP</b>으로 받아 압축을 풀거나 <code>git clone</code>으로 받습니다.</li>
        <li>받은 폴더에서 터미널을 열고 <code>npm run spotify-auth -- &lt;Client ID&gt; &lt;Client secret&gt;</code>을 실행합니다. 따로 설치할 것은 없습니다. 터미널에 표시되는 <code>https://accounts.spotify.com/authorize?…</code> 주소를 PC 브라우저로 열어 로그인하면 터미널에 <b>Refresh Token</b>이 출력됩니다.</li>
        <li>아래 세 칸에 Client ID, Client secret, Refresh Token을 입력합니다. 입력하면 바로 저장됩니다.</li>
      </ol>
      <p class="hint">2026년 2월부터 Spotify 개발자 앱(Development Mode)은 앱을 만든 계정이 Spotify Premium을 구독 중일 때만 동작합니다. Refresh Token은 계정의 재생을 제어할 수 있으니 공유하지 마세요.</p>
    </section>
    <section><h2>연결 정보</h2>
      <form id="spotify-form" autocomplete="off">
        <label for="client-id">Client ID</label><input id="client-id" autocomplete="off" spellcheck="false" autocapitalize="off">
        <label for="client-secret">Client Secret</label><input id="client-secret" type="password" autocomplete="off">
        <label for="refresh-token">Refresh Token</label><input id="refresh-token" type="password" autocomplete="off">
      </form>
      <p id="spotify-status" role="status"></p>
    </section>
    <p class="hint">연결 정보는 이 앱 저장소(Even 앱)에 보관합니다. OS 보안 저장소는 아닙니다.</p>
    <button id="forget" class="action danger" type="button">연결 정보 삭제</button>
  </div>
  <div class="page" id="page-sync" hidden>
    <header class="bar">${back}<h1>가사 싱크 보정</h1></header>
    <section><h2>보정값</h2>
      <form id="sync-form"><label for="offset">보정 (ms) <span>+면 가사가 빨라짐</span></label>
        <input id="offset" type="number" inputmode="numeric" step="50" min="-${OFFSET_LIMIT_MS}" max="${OFFSET_LIMIT_MS}" required></form>
      <p id="sync-status" role="status"></p>
    </section>
    <p class="hint">Bluetooth 지연 등으로 가사가 늦게 바뀌면 + 값을, 일찍 바뀌면 − 값을 넣습니다. 진행 시간에도 같이 적용됩니다.</p>
  </div>
  <div class="page" id="page-cache" hidden>
    <header class="bar">${back}<h1>가사 캐시</h1></header>
    <section><h2>보관한 가사</h2><p id="cache-stats"></p><p id="cache-current"></p></section>
    <p class="hint">lrclib에서 한 번 받은 가사는 이 휴대폰에 보관해 두고, 같은 곡을 다시 재생하면 서버에 묻지 않고 바로 표시합니다. 가사를 찾지 못한 곡은 보관하지 않고 다음 재생 때 다시 찾습니다. 최근에 쓴 ${CACHE_LIMITS.entries}곡(약 ${Math.round(CACHE_LIMITS.chars * 2 / 1e6)}MB)까지 보관하며, 넘치면 가장 오래 쓰지 않은 곡부터 지웁니다. 앱을 업데이트하면 비워집니다.</p>
    <button id="cache-refetch" class="action" type="button">지금 곡 가사 다시 받기</button>
    <button id="cache-clear" class="action danger" type="button">가사 캐시 모두 삭제</button>
    <p id="cache-status" role="status"></p>
  </div>
  <div class="page" id="page-glasses" hidden>
    <header class="bar">${back}<h1>G2 안경</h1></header>
    <section><h2>상태</h2><p id="glasses-detail">G2 연결 전</p></section>
    <button id="g2" class="action" type="button">G2 다시 연결</button>
    <p class="hint">다시 연결하면 안경 화면 전체를 새로 그립니다.</p>
  </div>
  <p id="error" role="alert"></p>
  </main>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
// Status lines are written on every tick; leave the DOM alone when nothing changed.
const setText = (id: string, text: string) => { const node = el(id); if (node.textContent !== text) node.textContent = text; };

const player = new SpotifyPlayer(() => { drawPhone(); scheduleRender(); });

// --- Glasses --------------------------------------------------------------------------------------------------------
type Box = { id: number; name: string; x: number; y: number; width: number; height: number; border: number; borderColor: number; radius: number; padding: number; color: number; capture?: boolean; content: string };
let bridge: EvenAppBridge | undefined;
let offEvents: (() => void) | undefined;
let g2Connecting = false;
let pageReady = false;
let renderBusy = false;
let renderAgain = false;
let renderQueued = false;
let rendered: Box[] | null = null;
// Terminal: the system closed the app (SYSTEM_EXIT / ABNORMAL_EXIT) or the WebView is going away.
let disposed = false;
// No rendering and no Spotify polling while paused:
// - background: the glasses page is behind another screen (FOREGROUND_EXIT). FOREGROUND_ENTER ends it.
// - closed: a send failed after the exit confirmation was requested, so the user most likely closed the page.
// - failed: a send failed otherwise (Bluetooth). Returning to the phone page retries.
// Input from the glasses (the page is evidently there) and the phone's reconnect button end any pause. Nothing else
// redraws a closed or backgrounded page, so the app never reopens itself after the user left it.
type Pause = 'background' | 'closed' | 'failed';
let pausedFor: Pause | null = null;
const PAUSE_STATUS: Record<Pause, [string, string]> = {
  background: ['G2에서 다른 화면 표시 중', ''],
  closed: ['G2 화면을 닫았습니다', 'G2 다시 연결로 다시 표시합니다'],
  failed: ['G2 표시 실패', 'G2 다시 연결을 눌러 주세요'],
};
// Set while the system exit confirmation may be up. Whether the user confirmed is not reported, so the next failed
// send stands for "the page is closed" (as in even-minitimer); a send that succeeds means the exit was cancelled.
let exitAsked = false;
let exitAsking = false;

const glassesStatus = (summary: string, detail = '') => { setText('glasses', summary); setText('glasses-detail', detail ? `${summary} · ${detail}` : summary); };
function screen() { return playerScreen(player.view(), player.lyrics, Date.now(), { units: PLAYER_UNITS }); }
// Changes made in one event are coalesced in a microtask rather than a timer: with the phone screen off the WebView
// throttles timers to a second or more, while microtasks still run as soon as the event is handled.
function scheduleRender() {
  if (!pageReady || pausedFor || disposed || renderQueued) return;
  renderQueued = true;
  queueMicrotask(() => { renderQueued = false; void renderG2(); });
}
async function renderG2() {
  const g2 = bridge;
  if (!g2 || disposed || pausedFor) return;
  if (renderBusy) { renderAgain = true; return; }
  renderBusy = true;
  try {
    const layout: Box[] = playerLayout(screen());
    const started = performance.now();
    let sent = 0;
    if (!pageReady) {
      const page = { containerTotalNum: layout.length, textObject: layout.map(c => new TextContainerProperty({
        xPosition: c.x, yPosition: c.y, width: c.width, height: c.height, borderWidth: c.border, borderColor: c.borderColor,
        borderRadius: c.radius, paddingLength: c.padding, containerID: c.id, containerName: c.name,
        isEventCapture: c.capture ? 1 : 0, textColor: c.color, content: c.content })) };
      // The startup page exists only once per launch; after a reconnect or a failed update, rebuild it instead.
      const result = await g2.createStartUpPageContainer(new CreateStartUpPageContainer(page));
      if (result !== 0 && !await g2.rebuildPageContainer(new RebuildPageContainer(page))) throw new Error(`G2 화면 구성 실패 (시작 코드 ${result})`);
      pageReady = true; sent++;
    } else {
      // Only changed text is sent, so an unchanged second costs no Bluetooth traffic.
      for (const [i, c] of layout.entries()) {
        if (c.content === rendered![i].content) continue;
        if (!await g2.textContainerUpgrade(new TextContainerUpgrade({ containerID: c.id, containerName: c.name, content: c.content })))
          throw new Error(`G2 표시 실패: ${c.name}`);
        sent++;
      }
    }
    rendered = layout;
    if (sent) { exitAsked = false; glassesStatus('G2 표시 중', `마지막 전송 ${Math.round(performance.now() - started)}ms`); }
  } catch (error) {
    if (!exitAsked) console.warn('[G2] render failed', error instanceof Error ? error.message : String(error));
    pause(exitAsked ? 'closed' : 'failed');
    exitAsked = false;
  } finally {
    renderBusy = false;
    if (renderAgain) { renderAgain = false; void renderG2(); }
  }
}
function pause(reason: Pause) {
  if (disposed) return;
  pausedFor = reason; player.stop();
  // A backgrounded page keeps its containers; after a failed send the next render builds the page again.
  if (reason !== 'background') { pageReady = false; rendered = null; }
  glassesStatus(...PAUSE_STATUS[reason]);
}
function resume() {
  if (disposed || !pausedFor) return;
  pausedFor = null; player.start(); void renderG2();
}
// Root-page double tap: the system's exit confirmation (mode 1) decides; cancelling keeps the app running.
async function requestExit() {
  const g2 = bridge;
  if (!g2 || exitAsking || disposed) return;
  exitAsking = true; exitAsked = true;
  try { if (!await g2.shutDownPageContainer(1)) console.warn('[G2] exit confirmation was not shown'); }
  catch (error) { console.warn('[G2] exit request failed', error instanceof Error ? error.message : String(error)); }
  finally { exitAsking = false; }
}
// Everything the app runs stops here: Spotify polling, the render ticker and the glasses event subscription.
function dispose() {
  if (disposed) return;
  disposed = true;
  player.stop(); clearInterval(ticker); offEvents?.(); offEvents = undefined;
  glassesStatus('앱 종료됨');
}
const GESTURES = new Map<number, 'tap' | 'double' | 'up' | 'down'>([
  [OsEventTypeList.CLICK_EVENT, 'tap'], [OsEventTypeList.DOUBLE_CLICK_EVENT, 'double'],
  [OsEventTypeList.SCROLL_TOP_EVENT, 'up'], [OsEventTypeList.SCROLL_BOTTOM_EVENT, 'down'],
]);
function onG2Event(event: EvenHubEvent) {
  // Glasses input is handled with the phone screen off too: that is how the glasses are normally worn.
  if (disposed) return;
  if (event.audioEvent || event.sysEvent?.imuData) return;
  const input = event.sysEvent ?? event.textEvent ?? event.listEvent;
  if (!input) return;
  // A click arrives without an event type (protobuf omits the default 0).
  const type = input.eventType ?? OsEventTypeList.CLICK_EVENT;
  if (type === OsEventTypeList.SYSTEM_EXIT_EVENT || type === OsEventTypeList.ABNORMAL_EXIT_EVENT) { dispose(); return; }
  if (type === OsEventTypeList.FOREGROUND_EXIT_EVENT) { pause('background'); return; }
  if (type === OsEventTypeList.FOREGROUND_ENTER_EVENT) { resume(); return; }
  const kind = GESTURES.get(type);
  if (!kind) return;
  // Input proves the page is on the glasses, so a pause ends (the exit may have been cancelled after a failed send).
  resume();
  const action = playerGesture(kind, player.configured && !!player.track);
  if (action === 'exit') void requestExit();
  else if (action) void player.control(action);
}
const inEvenApp = () => typeof (window as unknown as { flutter_inappwebview?: { callHandler?: unknown } }).flutter_inappwebview?.callHandler === 'function';
async function connectG2(manual = false) {
  if (g2Connecting || disposed) return;
  if (!inEvenApp()) { glassesStatus('Even 앱에서 실행하면 G2에 연결됩니다'); return; }
  g2Connecting = true;
  glassesStatus('G2 연결 중');
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const next = await Promise.race([waitForEvenAppBridge(), new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('timeout')), 8000); })]);
    if (disposed) return;
    bridge = next;
    attachStorage(next);
    offEvents?.(); offEvents = next.onEvenHubEvent(onG2Event);
    // A manual reconnect redraws the whole page, in case the glasses lost it, and ends any pause. A failed send is
    // retried on any reconnect.
    if (manual || pausedFor === 'failed') { pausedFor = null; pageReady = false; rendered = null; }
    if (pausedFor) { glassesStatus(...PAUSE_STATUS[pausedFor]); return; }
    player.start();
    await renderG2();
  } catch { glassesStatus('Even 앱에서 G2 연결을 확인하세요'); }
  finally { clearTimeout(timeout); g2Connecting = false; }
}
// Lyrics change line by line and the elapsed time every second; a 200ms tick keeps them close to the music.
const ticker = setInterval(() => {
  if (pageReady && !pausedFor) void renderG2();
  drawNow();
}, 200);

// --- Phone ----------------------------------------------------------------------------------------------------------
// Pages follow the URL hash, so the system back gesture returns to the list.
const PAGES = ['home', 'spotify', 'sync', 'cache', 'glasses'];
let openedInApp = false;
function route() {
  const hash = location.hash.slice(1), page = PAGES.includes(hash) ? hash : 'home';
  for (const name of PAGES) el(`page-${name}`).hidden = name !== page;
  drawPhone();
  window.scrollTo(0, 0);
}
document.addEventListener('click', event => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-open], [data-back]');
  if (!target) return;
  if (target.dataset.open) { openedInApp = true; location.hash = target.dataset.open; }
  else if (openedInApp) history.back(); else location.hash = '';
});
window.addEventListener('hashchange', route);

const FIELDS = { clientId: 'client-id', clientSecret: 'client-secret', refreshToken: 'refresh-token' } as const;
type CredentialKey = keyof typeof FIELDS;
const offsetLabel = (ms: number) => `${ms > 0 ? '+' : ''}${ms}ms`;
function drawPhone() {
  const view = player.view();
  const filled = (Object.keys(FIELDS) as CredentialKey[]).some(key => player.settings[key]);
  setText('spotify-summary', !view.configured ? (filled ? '입력 필요' : '설정 안 됨') : view.error ? '오류' : '연결됨');
  setText('spotify-status', !view.configured ? (filled ? '세 칸을 모두 입력하면 연결합니다.' : '')
    : view.error ? `오류: ${view.error}`
    : view.track ? `연결됨 · ${view.track.isPlaying ? '재생 중' : '일시정지'} · ${view.track.title} — ${view.track.artist}`
    : player.active ? '연결됨 · 재생 중인 곡 없음' : '저장됨');
  setText('sync-summary', offsetLabel(player.settings.offsetMs));
  const cache = player.cacheStats(), source = player.lyricsSource;
  setText('cache-summary', `${cache.count}곡`);
  setText('cache-stats', `${cache.count}곡 · 약 ${Math.ceil(cache.chars * 2 / 1024)}KB`);
  setText('cache-current', !view.track ? '지금 재생 중인 곡이 없습니다.'
    : view.lyricsLoading ? `지금 곡(${view.track.title}): lrclib에서 가사를 찾는 중`
    : source?.from === 'cache' ? `지금 곡(${view.track.title}): 캐시에서 불러옴`
    : source?.from === 'lrclib' ? `지금 곡(${view.track.title}): lrclib에서 받음 · ${source.saved ? '캐시에 저장함' : '저장 공간이 부족해 캐시에 저장하지 못함'}`
    : `지금 곡(${view.track.title}): 가사 없음`);
  el<HTMLButtonElement>('cache-refetch').disabled = !view.track || view.lyricsLoading;
  drawNow();
}
// The home card follows the same interpolated position and lyric line as the glasses.
function drawNow() {
  const view = player.view(), track = view.track;
  setText('now-status', !view.configured ? 'Spotify 연결 전' : view.error && !track ? `오류 · ${view.error}`
    : !track ? '재생 중인 곡 없음' : track.isPlaying ? '재생 중' : '일시정지');
  setText('now-title', track?.title || '—');
  setText('now-artist', track?.artist ?? '');
  const seconds = progressAt(track, Date.now(), view.offsetSeconds);
  setText('now-time', track ? `${formatTime(seconds)} / ${formatTime(track.durationSeconds)}` : '');
  const window = track ? lyricWindow(player.lyrics, seconds, track.durationSeconds) : null;
  setText('now-lyric', !track ? '' : window ? window.current : view.lyricsLoading ? '가사를 찾는 중' : '가사 없음');
}

for (const key of Object.keys(FIELDS) as CredentialKey[]) el<HTMLInputElement>(FIELDS[key]).value = player.settings[key];
el<HTMLInputElement>('offset').value = String(player.settings.offsetMs);
// Settings save as soon as a field is left or Enter is pressed; there are no save buttons.
el('spotify-form').addEventListener('submit', event => event.preventDefault());
el('spotify-form').addEventListener('change', () => {
  const value = (key: CredentialKey) => el<HTMLInputElement>(FIELDS[key]).value.trim();
  const next: SpotifySettings = { ...player.settings, clientId: value('clientId'), clientSecret: value('clientSecret'), refreshToken: value('refreshToken') };
  if ((Object.keys(FIELDS) as CredentialKey[]).every(key => next[key] === player.settings[key])) return;
  try { player.save(next); } catch { setText('spotify-status', '설정을 저장하지 못했습니다.'); }
});
el('sync-form').addEventListener('submit', event => event.preventDefault());
el('sync-form').addEventListener('change', () => {
  const offset = Number(el<HTMLInputElement>('offset').value);
  if (!Number.isInteger(offset) || Math.abs(offset) > OFFSET_LIMIT_MS) { setText('sync-status', `-${OFFSET_LIMIT_MS}~${OFFSET_LIMIT_MS} 사이의 정수를 입력하세요.`); return; }
  try { player.setOffset(offset); setText('sync-status', `${offsetLabel(player.settings.offsetMs)}로 저장했습니다.`); }
  catch { setText('sync-status', '설정을 저장하지 못했습니다.'); }
});
// Deleting needs a second press within a few seconds.
function confirmButton(id: string, run: () => void) {
  const button = el(id), label = button.textContent!;
  let timer: ReturnType<typeof setTimeout> | undefined;
  button.addEventListener('click', () => {
    if (timer === undefined) {
      button.textContent = '한 번 더 누르면 삭제';
      timer = setTimeout(() => { timer = undefined; button.textContent = label; }, 4000);
      return;
    }
    clearTimeout(timer); timer = undefined; button.textContent = label;
    run();
  });
}
confirmButton('forget', () => {
  try { player.forget(); } catch { setText('spotify-status', '연결 정보를 삭제하지 못했습니다.'); return; }
  for (const key of Object.keys(FIELDS) as CredentialKey[]) el<HTMLInputElement>(FIELDS[key]).value = '';
  setText('spotify-status', '연결 정보를 삭제했습니다.');
});
confirmButton('cache-clear', () => { player.clearLyricsCache(); setText('cache-status', '가사 캐시를 모두 삭제했습니다.'); });
el('cache-refetch').addEventListener('click', () => { player.refetchLyrics(); setText('cache-status', ''); });
el('g2').addEventListener('click', () => { void connectG2(true); });

// --- Lifecycle ------------------------------------------------------------------------------------------------------
// Returning to the phone page refreshes the connection and retries a failed send, but a closed or backgrounded glasses
// page comes back only through the glasses or the reconnect button (connectG2 leaves those pauses alone).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void connectG2(); });
window.addEventListener('pagehide', dispose, { once: true });
// A page restored from the back/forward cache was disposed when it was hidden; start it afresh.
window.addEventListener('pageshow', event => { if (event.persisted) window.location.reload(); });
route();
player.start();
void connectG2();
// Dispose timers and listeners on module replacement, then boot once with the new code.
if (import.meta.hot) {
  import.meta.hot.dispose(dispose);
  import.meta.hot.accept(() => window.location.reload());
}
