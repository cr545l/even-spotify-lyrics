// One-time Spotify login on the PC that prints a refresh token for the phone app's Spotify settings.
// Spotify accepts http redirect URIs only on loopback addresses, which the glasses app cannot receive, so the
// authorization code flow runs here. Register http://127.0.0.1:8765/callback as a Redirect URI of your Spotify app
// (another port: set SPOTIFY_AUTH_PORT and register that port instead).
// Usage: npm run spotify-auth -- <client-id> <client-secret>   (or SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET)
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';

const clientId = process.argv[2] || process.env.SPOTIFY_CLIENT_ID;
const clientSecret = process.argv[3] || process.env.SPOTIFY_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  console.error('사용법: npm run spotify-auth -- <Client ID> <Client Secret>');
  process.exit(1);
}
const PORT = Number(process.env.SPOTIFY_AUTH_PORT) || 8765;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
// Read playback state and control it, the same scopes as DisplayPlusMusic.
const SCOPES = 'user-read-playback-state user-modify-playback-state';
const state = randomBytes(16).toString('hex');
const authorize = new URL('https://accounts.spotify.com/authorize');
authorize.search = new URLSearchParams({ response_type: 'code', client_id: clientId, scope: SCOPES, redirect_uri: REDIRECT, state }).toString();

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', REDIRECT);
  if (url.pathname !== '/callback') { response.writeHead(404).end(); return; }
  const finish = (status, message) => { response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(message); server.close(); };
  if (url.searchParams.get('state') !== state) return finish(400, '상태 값이 일치하지 않습니다. 다시 실행하세요.');
  const code = url.searchParams.get('code');
  if (!code) return finish(400, `로그인이 취소되었습니다: ${url.searchParams.get('error') ?? 'unknown'}`);
  const token = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}` },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT }),
  }).then(r => r.json()).catch(error => ({ error: String(error) }));
  if (!token.refresh_token) {
    console.error('토큰 교환 실패:', token.error_description ?? token.error ?? token);
    return finish(500, '토큰 교환에 실패했습니다. 터미널을 확인하세요.');
  }
  // Printed only to this terminal; it grants control of the account's playback, so do not share it.
  console.log('\nRefresh Token (휴대폰 앱의 Spotify 설정에 붙여 넣으세요. 다른 곳에 공유하지 마세요):\n');
  console.log(token.refresh_token, '\n');
  finish(200, '완료되었습니다. 터미널에 표시된 Refresh Token을 휴대폰 앱에 입력하고 이 창을 닫으세요.');
});
server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`포트 ${PORT}를 다른 프로그램이 사용 중입니다. 다른 포트로 실행하세요. 예 (PowerShell):`);
    console.error(`  $env:SPOTIFY_AUTH_PORT=8766; npm run spotify-auth -- <Client ID> <Client Secret>`);
    console.error('그 포트의 주소(http://127.0.0.1:<포트>/callback)도 Spotify 앱의 Redirect URIs에 등록해야 합니다.');
  } else console.error(error);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Spotify 앱의 Redirect URIs에 ${REDIRECT} 가 등록되어 있어야 합니다.`);
  console.log('브라우저에서 아래 주소를 열어 Spotify에 로그인하세요:\n');
  console.log(authorize.toString(), '\n');
});
