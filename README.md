# scope1090-fe

scope1090의 프론트엔드입니다. 한국 상공의 실시간 항공기 지도, 검색, 과거 항적, 항공 이벤트, 공항 통행량 화면을 제공합니다. Vue 3, Vite, MapLibre GL, deck.gl을 사용합니다.

## 요구 사항

- Node.js `^22.18.0` 또는 `>=24.12.0`

```sh
npm install
```

## 실행

| 명령 | 설명 |
|---|---|
| `npm run dev` | 실제 api에 연결합니다. 기본 대상은 `http://127.0.0.1:8080`입니다. |
| `npm run dev:mock` | 목 서버(`http://127.0.0.1:8089`)와 함께 실행합니다. api 없이 모든 화면을 확인할 수 있습니다. |
| `npm run dev:load` | 대량 항공기(목) 표시 부하 모드로 실행합니다. 주소에 `?limit=3000`을 붙이면 상한 3000으로 구독합니다. |

Vite 프록시가 `/api`와 `/ws`를 대상 서버로 넘깁니다(`vite.config.ts`). 개발 서버는 `http://localhost:5173`입니다.

### 실제 api에 연결하기

1. api(`scope1090-be`)를 `127.0.0.1:8080`에서 실행합니다. 준비되면 `GET /api/v1/status`의 `ready`가 `true`입니다.
2. fe를 실행합니다.

   ```sh
   SCOPE_API_TARGET=http://127.0.0.1:8080 npm run dev
   ```

api 주소가 다르면 `SCOPE_API_TARGET`으로 바꿉니다.

- api의 WebSocket은 출처가 `http://localhost:*` 또는 `http://127.0.0.1:*`인 요청만 받습니다. 개발 서버를 다른 호스트 이름으로 열면 연결이 거부됩니다.
- 공항 통행량과 이벤트의 공항 필터는 api와 processor가 공항 CSV를 읽은 경우에만 동작합니다. `scope1090-be`의 `tools/fetch-static.sh`로 받을 수 있습니다.

### 환경 변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `SCOPE_API_TARGET` | `http://127.0.0.1:8080` (목 모드는 `:8089`) | 개발 서버 프록시 대상 |
| `VITE_API_BASE` | `/api/v1` | REST 기본 경로 |
| `VITE_WS_URL` | `/ws/aircraft` | WebSocket 주소 |
| `VITE_DATA_SOURCE` | (없음) | 지정하면 하단 출처를 이 문구로 고정합니다. 없으면 수신한 항공기의 `source`(`adsb_fi`, `adsb_lol`, `replay`)에 따라 adsb.fi 링크와 adsb.lol(ODbL 1.0) 표기를 보여줍니다. |

## 목 서버 시나리오

`SCOPE_MOCK_SCENARIO`로 오류 상황을 재현합니다.

```sh
SCOPE_MOCK_SCENARIO=not-ready npm run dev:mock
```

| 값 | 재현하는 상황 |
|---|---|
| `not-ready` | 시작 후 8초 동안 `NOT_READY` 응답 |
| `truncated` | 구독 결과를 10대로 잘라 `truncated: true` 전달 |
| `gap` | 중간에 `seq` 갭 발생 (재구독 확인) |
| `disconnect` | 중간에 연결 끊김 (재연결 확인) |
| `agent-rate-limit`, `agent-not-ready`, `agent-timeout` | AI 질의 오류 응답 |

목 모드에서만 AI 질의 화면이 보이고, 주소에 `?auth=mock`을 붙이면 모의 인증 화면을 사용할 수 있습니다. 둘 다 실제 api가 없는 상태의 미리보기입니다.

## 검증

```sh
npm run lint
npm run type-check
npm test
npm run build
```

CI(`.github/workflows/ci.yml`)는 `npm ci`, `lint`, `test`, `build`를 실행합니다.

## 알아 둘 점

- 지도 스타일은 기본으로 `https://demotiles.maplibre.org/style.json`을 불러옵니다. 주소에 `?style=<https 주소>`를 붙여 다른 스타일로 바꿀 수 있고, 실패하면 기본 스타일로 돌아갑니다.
- WebSocket `delta` 메시지에는 `truncated`가 없어서, 표시 상한에 도달한 뒤의 상태는 구독 직후 `snapshot`의 값으로만 표시합니다.
