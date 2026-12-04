# Spotify Lyrics

Spotify에서 재생 중인 곡과 실시간 가사를 Even G2 안경에 띄우는 독립 Even Hub 앱입니다. `../eveng2-hecaton`의 음악 기능 중 Spotify 연동 부분을 떼어 냈습니다. 그 기능은 [DisplayPlus Music](https://github.com/Oliemanq/DisplayPlusMusic)(ISC, `THIRD_PARTY_NOTICES.md`)에서 옮겨 온 것입니다.

- 재생 정보와 재생 제어: Spotify Web API
- 가사: [lrclib.net](https://lrclib.net). Spotify 앱에 보이는 Musixmatch 가사는 공개 API가 없어 사용하지 않습니다.

## 준비

2026년 2월부터 Spotify 개발자 앱(Development Mode)은 앱을 만든 계정이 **Spotify Premium**을 구독 중일 때만 동작합니다. 사용자는 각자 자기 Spotify 개발자 앱을 만들어 연결합니다.

1. [Spotify 개발자 대시보드](https://developer.spotify.com/dashboard)에서 **Create app**으로 앱을 만들고, 사용할 API로 **Web API**를 고릅니다.
2. 앱 설정의 **Redirect URIs**에 `http://127.0.0.1:8765/callback`을 추가합니다.
3. PC의 이 폴더에서 `npm run spotify-auth -- <Client ID> <Client Secret>`을 실행하고, 터미널에 표시되는 주소를 브라우저로 열어 로그인합니다. 터미널에 Refresh Token이 출력됩니다. 8765 포트를 다른 프로그램이 쓰면 `SPOTIFY_AUTH_PORT`로 다른 포트를 지정하고 그 주소를 Redirect URI로 등록합니다.
4. 휴대폰 앱의 **Spotify** 항목에 Client ID, Client Secret, Refresh Token을 입력합니다. 입력하면 바로 저장됩니다.

Spotify는 http 리디렉션을 루프백 주소에만 허용하므로, 안경 앱 안에서 로그인하는 대신 PC에서 한 번 토큰을 받습니다. Refresh Token은 계정의 재생을 제어할 수 있으니 공유하지 마세요. 연결 정보는 localStorage와 Even 앱 저장소(`bridge.setLocalStorage`)에 함께 저장되므로 패키지를 업데이트해도 유지됩니다(`src/storage.ts`, `src/boot.ts`).

## 안경 화면과 조작

제목 줄(재생 상태·곡·아티스트), 경과 시간·진행 막대·전체 시간, 이전·현재·다음 가사 줄을 표시합니다. 현재 줄은 테두리 안에 최대 두 줄로 보여 줍니다. 맨 아래 줄은 조작 안내이자 입력 컨테이너입니다.

| 조작 | 동작 |
| --- | --- |
| 탭 | 재생 / 일시정지 |
| 위 / 아래 | 이전 곡 / 다음 곡 |
| 두 번 탭 | 시스템 종료 확인(`bridge.shutDownPageContainer(1)`, Even Hub 심사 규칙). 확인하면 안경 페이지가 닫히고, 취소하면 그대로 표시합니다 |

재생 정보가 없을 때(미설정, 재생 중인 곡 없음, 오류)는 탭과 스와이프를 무시하고 두 번 탭만 동작합니다. 재생 명령이 실패하면(예: 활성 기기 없음) 제목 줄에 3초 동안 이유를 표시합니다.

## 휴대폰 화면

- **지금 재생 카드**: 상태, 곡·아티스트, 진행 시간, 현재 가사 줄. 안경과 같은 보간 위치를 씁니다.
- **Spotify**: 연결 방법, 연결 정보 입력(바로 저장), 연결 상태·오류, `연결 정보 삭제`(4초 안에 한 번 더 눌러야 삭제).
- **G2 안경**: 연결·표시 상태, 마지막 전송 시간, `G2 다시 연결`(안경 화면 전체를 새로 그림).
- **가사 싱크 보정**: ±10000ms. Bluetooth 지연 등으로 가사가 늦으면 + 값. 진행 시간에도 같이 적용됩니다.
- **가사 캐시**: 보관한 곡 수와 크기, 지금 곡의 가사 출처(캐시 / lrclib에서 받아 저장 / 가사 없음). `지금 곡 가사 다시 받기`는 이 곡의 보관본을 지우고 lrclib에서 다시 받습니다(잘못 잡힌 가사, lrclib에서 고쳐진 가사). `가사 캐시 모두 삭제`는 4초 안에 한 번 더 눌러야 삭제합니다.

## 동작

- 재생 정보(`GET /me/player`)를 1초마다 가져오고, 그 사이의 진행 위치는 로컬에서 보간합니다. 연속으로 실패하면 간격을 늘리고(최대 30초), 429 응답은 `Retry-After`만큼 기다립니다. 연결 정보가 바뀌면 진행 중이던 요청 결과는 버립니다.
- 안경은 200ms마다 화면을 계산하지만 바뀐 텍스트 컨테이너만 `textContainerUpgrade`로 보냅니다. 재생 중에는 보통 1초에 경과 시간·막대 정도만 전송됩니다. 컨테이너 모양은 고정이라 페이지를 다시 구성하지 않습니다.
- 가사는 lrclib에서 정확히 일치하는 곡을 먼저 찾고, 없으면 제목의 `(feat. …)`·리마스터 표기를 뺀 검색에서 길이가 ±3초 안인 결과(동기화 가사 우선)를 고릅니다. 국내 곡은 lrclib에 영문 이름으로만 등록된 경우가 많아, 같은 곡의 영문 메타데이터(`GET /tracks/{id}`, `Accept-Language: en`)로 한 번 더 찾습니다. 네트워크 오류로 실패한 조회는 10초 뒤 최대 3번까지 다시 시도합니다.
- **가사 캐시**(`shared/lyrics-cache.mjs`): lrclib에서 가사를 찾으면 원문(LRC/평문)을 Spotify 곡 ID별로 휴대폰 localStorage에 보관합니다. 같은 곡을 다시 재생하면 앱을 다시 켰더라도 첫 폴링에서 바로 보관본을 쓰고 lrclib·Spotify에 가사 조회 요청을 보내지 않습니다. 가사를 찾지 못한 곡은 보관하지 않으므로, 나중에 lrclib에 가사가 생기면 다음 재생 때 찾습니다. 최근에 쓴 300곡, 약 1,000,000자(UTF-16 약 2MB)까지 보관하고 넘치면 가장 오래 쓰지 않은 곡부터 지웁니다. 같은 localStorage에 있는 설정이 밀려나지 않도록 저장 공간이 가득 차면 오래된 가사를 더 지우고 다시 시도하며, 그래도 안 되면 보관하지 않습니다. 캐시는 Even 앱 저장소로 미러링하지 않으므로 패키지를 업데이트하면 비워집니다.
- 동기화 가사는 줄 단위로 맞춥니다(단어 단위 표시는 Bluetooth 전송량 때문에 생략). 시간 정보가 없는 가사는 재생 비율에 맞춰 넘깁니다.
- Spotify 오류는 사용자가 조치할 수 있는 문구로 바꿔 표시합니다: 401 인증 만료, 403 Premium 필요, 404 재생 중인 기기 없음, `invalid_grant` Refresh Token 만료, `invalid_client` Client ID/Secret 오류.

### 수명주기

| 상황 | 처리 |
| --- | --- |
| 두 번 탭 | `shutDownPageContainer(1)`로 종료 확인 요청. 그 뒤 첫 전송이 실패하면 닫힌 것으로 보고 폴링·전송을 멈춥니다(페이지를 다시 만들지 않음). 전송이 성공하면 취소된 것으로 봅니다 |
| `SYSTEM_EXIT_EVENT`, `ABNORMAL_EXIT_EVENT`, `pagehide` | 폴링, 타이머, 안경 이벤트 구독을 모두 해제(`dispose()`) |
| `FOREGROUND_EXIT_EVENT` | 폴링·전송 일시정지. `FOREGROUND_ENTER_EVENT` 또는 안경 입력으로 재개 |
| 전송 실패(Bluetooth 등) | 폴링·전송 일시정지. 휴대폰 화면 복귀, 안경 입력, `G2 다시 연결`로 재개 |

닫혔거나 다른 화면 뒤에 있는 안경 페이지는 안경 입력, `FOREGROUND_ENTER_EVENT`, `G2 다시 연결`로만 다시 표시합니다. 앱이 스스로 다시 뜨지 않게 하기 위해서입니다.

## Even Hub 심사 대비

`even-minitimer`, `even-conversation-assist`의 수정 이력에서 확인된 항목을 처음부터 반영했습니다. 자세한 규칙은 `AGENTS.md`에 있습니다.

| 항목 | 이 앱 |
| --- | --- |
| 루트 페이지 두 번 탭 → 시스템 종료 확인(`shutDownPageContainer(1)`) | 플레이어가 유일한 페이지이며 두 번 탭은 항상 종료 확인(`shared/gestures.mjs`) |
| 종료·시스템 이벤트 시 리소스 정리 | `dispose()`에서 폴링·타이머·구독 해제. 종료 후 페이지 재생성 없음 |
| 텍스트 컨테이너 8개, 전체 12개, 입력 컨테이너 1개 | 텍스트 8개, 입력 1개(`shared/layout.mjs`). 테스트로 고정 |
| 네트워크 whitelist는 실제 사용하는 출처만 | `accounts.spotify.com`, `api.spotify.com`, `lrclib.net`. 코드의 `fetch` 출처와 일치하는지 테스트로 확인 |
| 앱 이름 | `Spotify Lyrics`(사용자 결정). Spotify Developer Policy에는 "Spot"으로 시작하거나 Spotify와 혼동되는 이름을 금하는 조항이 있어, Spotify 쪽에서 문제를 제기할 수 있습니다 |

## 개발

Node.js 22 이상에서:

```powershell
npm ci
npm test
npm run dev          # http://localhost:5177
npm run simulator    # 다른 터미널에서 Even Hub 시뮬레이터 실행
npm run pack         # even-spotify-lyrics.ehpk 생성, app.json 버전 마지막 자리 +1
```

Hecaton의 **Build and Run**은 빌드 후 포트 5173에서 개발 서버와 시뮬레이터를, **Build and G2**는 포트 5174에서 실제 기기용 서버와 QR을 실행합니다(다른 G2 앱과 같은 런처). **Pack**은 `npm run pack`을 실행하고 `even-spotify-lyrics.ehpk`를 확인합니다.

## 검증

`npm test`(18개):

- 가사: LRC 파싱(단어 태그, 간주 표시), 줄 찾기, 비동기 가사 비율 진행, 검색 제목 정리, 검색 결과 선택(lrclib 오류 응답 포함).
- 가사 캐시: 곡별 저장·조회와 다음 실행에서의 재사용, 빈 가사 거부, 곡 수·글자 수 상한과 최근 사용 순 정리(조회도 사용으로 계산), 저장 공간이 가득 찼을 때 다른 데이터는 두고 오래된 가사만 정리, 손상된 인덱스·항목 처리, 전체 삭제, localStorage가 없을 때 세션 내 동작.
- 플레이어 화면: 진행 보간·보정·범위 제한, 진행 막대 길이 고정, 미설정·재생 없음·오류 화면, 재생 화면, 제어 실패 알림, 긴 가사 두 줄 처리.
- 레이아웃: SDK 제한(텍스트 8개 이하, 입력 컨테이너 1개, ID 중복 없음), 화면 범위, 컨테이너 안에서 줄이 넘치지 않음, 진행 중 위치·크기 불변.
- 심사 대비: 두 번 탭 = 종료 확인, 즉시 종료 미사용, whitelist와 `fetch` 출처 일치, 앱 이름, Pack 패키지 이름 일치.

가사 캐시는 `src/spotify.ts`를 묶어 가짜 `fetch`로도 확인했습니다. 첫 재생에서는 lrclib에 1번 요청한 뒤 저장했고, 같은 곡을 계속 폴링해도 추가 요청이 없었습니다. 새 인스턴스(앱 재실행)에서는 첫 폴링 직후 캐시에서 가사를 표시했고 lrclib 요청이 늘지 않았습니다. `다시 받기`는 lrclib에 다시 요청했고, `모두 삭제` 뒤에는 설정 키만 남았습니다.

시뮬레이터 0.9.5 자동화 API(`--automation-port`)로 확인한 항목: 안경 페이지 생성(텍스트 컨테이너 8개), 미설정 화면 표시, 탭·위·아래 입력 수신(위·아래는 `player-hint` 컨테이너의 `textEvent`로 도착), 두 번 탭 시 `shutDownPageContainer(1)` 호출 후 안경 페이지 닫힘(시뮬레이터는 확인창 없이 바로 닫고 `SYSTEM_EXIT_EVENT`를 보내지 않음). 휴대폰 화면은 360px 폭에서 가로 넘침이 없음을 확인했습니다.

실기기에서 확인할 항목:

1. Spotify 연결 후 재생 정보·가사 표시, 탭(재생/일시정지)과 위·아래(이전/다음 곡).
2. 두 번 탭 시 시스템 종료 확인창이 뜨고, 확인하면 안경 페이지와 휴대폰 WebView가 닫히는지. 취소하면 계속 갱신되는지.
3. 종료 후 `SYSTEM_EXIT_EVENT`가 오는지, 앱이 다시 뜨지 않는지.
4. 다른 화면으로 갔다 돌아올 때 `FOREGROUND_EXIT_EVENT`/`FOREGROUND_ENTER_EVENT`로 멈췄다가 다시 갱신되는지.
5. 휴대폰 화면이 꺼진 상태에서 가사 줄 갱신 간격.

## 파일

| 파일 | 내용 |
| --- | --- |
| `src/main.ts` | 휴대폰 화면, 안경 렌더링·입력, 수명주기(종료·백그라운드·재연결) |
| `src/spotify.ts` | Spotify 토큰 갱신, 재생 정보 폴링·백오프, 재생 제어, lrclib 가사 조회 |
| `src/boot.ts`, `src/storage.ts` | Even 앱 저장소 복원·미러링 |
| `shared/player.mjs` | 진행 보간, 시간·막대 형식, 안경 화면 문구 |
| `shared/lyrics.mjs` | LRC 파싱, 가사 창, 검색 제목·결과 선택 |
| `shared/lyrics-cache.mjs` | 곡별 가사 보관(localStorage), 상한과 최근 사용 순 정리 |
| `shared/layout.mjs` | 안경 컨테이너 배치와 SDK 제한 |
| `shared/gestures.mjs` | 안경 입력 → 동작(두 번 탭 = 종료 확인) |
| `shared/display.mjs` | G2 글꼴 폭 기준 줄바꿈·자르기 |
| `scripts/spotify-auth.mjs` | PC에서 Refresh Token 받기 |
| `scripts/bump-build.mjs` | 패킹 때 `app.json` 버전 올리기 |
