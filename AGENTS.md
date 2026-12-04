# 프로젝트 작업 지침

- `hecaton.exe`를 강제로 종료하지 않는다.
- 이 앱은 `../eveng2-hecaton`의 음악(Spotify) 기능을 떼어 낸 독립 앱이다. Navidrome, 대시보드 카드, 알림 띠는 가져오지 않았다.

## Even Hub 심사 대비 (even-minitimer, even-conversation-assist에서 확인된 사항)

- 플레이어 화면이 앱의 유일한(루트) 페이지다. **루트 페이지의 두 번 탭은 반드시 `bridge.shutDownPageContainer(1)`로 시스템 종료 확인창을 연다.** 두 번 탭에 다른 기능(뒤로 가기, 재생 제어 등)을 붙이지 않는다. 즉시 종료(`shutDownPageContainer(0)`)도 쓰지 않는다. `tests/review.test.mjs`가 검사한다.
- 종료를 확인하면 안경 페이지가 닫힌다. 그 뒤에는 앱이 스스로 페이지를 다시 만들지 않는다. 전송 실패 후 자동 재생성(`createStartUpPageContainer`/`rebuildPageContainer`)을 넣지 않는다. 다시 표시하는 경로는 안경 입력, `FOREGROUND_ENTER_EVENT`, 휴대폰의 `G2 다시 연결` 버튼뿐이다.
- `SYSTEM_EXIT_EVENT`, `ABNORMAL_EXIT_EVENT`, `pagehide`에서는 Spotify 폴링, 타이머, 이벤트 구독을 모두 해제한다(`dispose()`). `FOREGROUND_EXIT_EVENT`에서는 폴링과 전송을 멈춘다.
- `app.json`의 네트워크 `whitelist`에는 실제로 `fetch`하는 출처만 넣는다(현재 `accounts.spotify.com`, `api.spotify.com`, `lrclib.net`). 요청 주소를 추가하거나 빼면 whitelist도 함께 고친다. `tests/review.test.mjs`가 둘이 같은지 검사한다.
- 표시 이름은 사용자가 정한 `Spotify Lyrics`이다(`app.json`, `index.html`). Spotify Developer Policy에는 앱 이름이 "Spot"으로 시작하거나 Spotify와 혼동되면 안 된다는 조항이 있다. 이를 알고 정한 이름이므로 임의로 바꾸지 않는다. 심사나 Spotify에서 문제를 제기하면 사용자에게 알린다.
- 가사 캐시(`shared/lyrics-cache.mjs`, 키 `g2-lyrics-cache:*`, `g2-lyrics-cache-index`)는 localStorage에만 둔다. Even 앱 저장소로 미러링하는 `src/storage.ts`의 `KEYS`에 넣지 않는다. 용량 상한(`CACHE_LIMITS`) 때문에 설정 저장이 밀려나지 않게 한다.

## Even G2 화면 구성

- `createStartUpPageContainer`와 `rebuildPageContainer`의 `textObject`는 페이지당 최대 **8개**다. 전체 컨테이너(`containerTotalNum`)는 최대 **12개**, `isEventCapture`는 정확히 1개다. 현재 플레이어 화면은 텍스트 컨테이너 8개를 모두 쓰므로, 요소를 추가하려면 기존 컨테이너를 합쳐야 한다. 9개가 되면 휴대폰 화면은 정상이어도 안경 페이지 생성이 실패한다.
- 입력 컨테이너(`player-hint`)는 한 줄을 넘지 않아야 한다. 넘치면 스크롤바가 생기고 스와이프를 컨테이너가 가져간다.
- 화면을 바꾸면 `npm test`(화면 구성 테스트 포함)를 실행하고, 시뮬레이터에서 안경 페이지가 실제로 표시되는지 확인한다(`npm run dev` 후 `npm run simulator`, 또는 `--automation-port`로 스크린샷).
