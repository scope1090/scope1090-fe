# scope1090-fe

한국 상공의 실시간 항공기 위치(ADS-B)를 지도에 보여주는 웹 화면입니다. 백엔드(`scope1090-be`)의 REST와 WebSocket만 사용하며, 개인 학습·포트폴리오 목적의 프로젝트입니다.

## 주요 기능

- 지도 위 실시간 항공기 표시(WebSocket 구독, 10초 외삽), 호버 툴팁, 최저 고도 필터, 하단 상태바
- 항공기 상세 패널, 항적 조회(1~24시간), 콜사인·ICAO24 검색
- 운항 이벤트 목록과 공항 통행량
- 로그인·회원가입, 내 계정(닉네임 수정, 탈퇴)
- 관심 항공기와 메모
- AI 질의(확인된 사실과 AI 추정을 구분해 표시, 로그인 필요)
- 관제 다크·주간 라이트 테마, 시스템 설정 따르기

## 기술 스택

Vue 3, Vite, TypeScript, MapLibre GL, deck.gl. 로그인 상태·사용자 정보·관심 항공기는 Pinia 스토어로, 화면 전환과 접근 제어는 Vue Router로 관리합니다. 실시간 항공기 데이터는 composable에 둡니다. 배포 서버에는 모든 경로를 `index.html`로 돌리는 설정이 필요합니다. 폰트(Pretendard, IBM Plex Mono)는 npm 패키지로 번들합니다.

Node.js `^22.18.0` 또는 `>=24.12.0`이 필요합니다.

## 시작하기

```sh
npm install
```

### 실제 백엔드에 연결해 개발

백엔드 api가 `http://127.0.0.1:8080`에서 실행 중이어야 합니다. Vite 개발 서버가 `/api`와 `/ws`를 api로 프록시합니다.

```sh
npm run dev
```

api 주소가 다르면 `SCOPE_API_TARGET`으로 지정합니다.

```sh
SCOPE_API_TARGET=http://127.0.0.1:8080 npm run dev
```

백엔드는 `http://localhost:*`와 `http://127.0.0.1:*` 출처만 허용합니다. 개발 서버를 다른 호스트명으로 열면 연결이 거부됩니다.

### 모의 서버로 개발

백엔드 없이 모의 항공기·이벤트·인증·AI 응답으로 화면을 확인합니다. 모의 서버는 `127.0.0.1:8089`를 사용하고, 화면 하단에 "모의 데이터"가 표시됩니다.

```sh
npm run dev:mock
```

2,000·3,000대 렌더링 부하를 보려면 `npm run dev:load`를 실행합니다.

## 환경 변수

실제 모드에서는 아직 백엔드가 준비되지 않았을 수 있는 기능을 환경 변수로 켭니다. 목 모드에서는 항상 켜집니다.

| 변수 | 설명 |
| --- | --- |
| `SCOPE_API_TARGET` | 개발 프록시가 가리킬 api 주소. 기본 `http://127.0.0.1:8080` |
| `VITE_API_BASE` | REST 기준 경로. 기본 `/api/v1` |
| `VITE_WS_URL` | WebSocket 경로. 기본 `/ws/aircraft` |
| `VITE_AI_QUERY=on` | 헤더의 AI 버튼 표시(LLM 비용 때문에 기본은 꺼짐) |
| `VITE_ACCOUNT_MANAGE=on` | 내 계정의 닉네임 수정·탈퇴 표시 |
| `VITE_WATCH_ITEMS=on` | 관심 항공기 표시 |
| `VITE_DATA_SOURCE` | 데이터 출처 표기를 직접 지정할 때 사용 |

브라우저에 노출되는 값이므로 비밀 값은 넣지 않습니다.

## 스크립트

| 명령 | 설명 |
| --- | --- |
| `npm run dev` | 개발 서버 |
| `npm run dev:mock` | 모의 서버와 개발 서버 |
| `npm run build` | 타입 검사와 프로덕션 빌드 |
| `npm run lint` | ESLint |
| `npm test` | 단위 테스트(Node 내장 테스트 러너) |
| `npm run format` | Prettier 적용 |

CI(`.github/workflows/ci.yml`)는 `npm ci`, `npm run lint`, `npm test`, `npm run build`를 실행합니다.

## 폴더 구조

- `src/App.vue`: 화면 배치, 패널 전환, 로그인 흐름
- `src/router.ts`: 라우트와 접근 가드
- `src/stores/`: 인증, 관심 항공기, 화면 입력값 스토어
- `src/MapView.vue`: MapLibre 지도와 deck.gl 레이어
- `src/useAircraftStream.ts`, `src/aircraftFeed.ts`: WebSocket 구독과 snapshot·delta 적용
- `src/auth.ts`: 토큰 저장·갱신
- `src/theme.ts`, `src/useTheme.ts`, `src/ThemeMenu.vue`: 테마
- `src/*Panel.vue`: 이벤트, 공항 통행량, 로그인·계정, 관심 항공기, AI 질의 패널
- `scripts/`: 모의 서버와 단위 테스트

## 지도와 데이터 출처

- 지도는 [CARTO](https://carto.com/basemaps/) Dark Matter(다크)와 Positron(라이트) 스타일을 사용합니다. 지도 오른쪽 아래에 `© OpenStreetMap contributors, © CARTO` 표기가 보여야 하며 가리지 않습니다. 개발 중에는 `?style=<https 스타일 주소>`로 다른 스타일을 지정할 수 있고, 불러오지 못하면 기본 스타일로 돌아갑니다.
- 항공기 데이터는 [adsb.fi](https://adsb.fi)와 [adsb.lol](https://adsb.lol)(ODbL 1.0)에서 받은 것이며, 화면 하단에 출처를 표기합니다.
