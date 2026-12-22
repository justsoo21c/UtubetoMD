# Claude Code Playbook Template

[![Claude Hunt](https://img.shields.io/badge/Claude_Hunt-강의-000000)](https://www.claude-hunt.com)
[![Docs](https://img.shields.io/badge/docs-claude--hunt-2563eb)](https://docs.claude-hunt.com)

> [Claude Hunt](https://www.claude-hunt.com) 강의용 Next.js 16 + React 19 템플릿.
> 사용법과 워크플로우 문서는 [docs.claude-hunt.com](https://docs.claude-hunt.com)에서 확인하세요.

## 기술 스택

Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · shadcn/ui · Bun · Vitest · Playwright

## 프로그램 실행 방법

이 앱(UtubetoMD)은 투자 전략 유튜브 영상 링크 하나를 넣으면 영상을 두 번 따로 읽어 비교하고, 서로 다른 곳만 확인받은 뒤 전략 문서(MD)와 S_Info 백테스트 요청문을 만들어 줍니다. 내 컴퓨터에서만 쓰는 앱이라 다른 기기에서는 열 수 없습니다.

### 처음 한 번만 준비

1. **Bun 설치**: [bun.sh](https://bun.sh)의 안내대로 설치한 뒤, 터미널에서 `bun --version`이 나오는지 확인합니다.
2. **Gemini API 키 발급**: [Google AI Studio](https://aistudio.google.com/apikey)에서 만듭니다. 결제 수단을 연결하지 않은 무료 키로 쓰는 앱입니다.
3. **부품 설치**: 이 폴더에서 아래를 실행합니다.

   ```bash
   bun install
   ```

4. **키 넣기**: `.env.example`을 복사해 `.env` 파일을 만들고, `GEMINI_API_KEY=` 뒤에 발급받은 키를 붙여 넣습니다. `.env`는 Git에 올라가지 않습니다. 키는 이 파일 밖(채팅, 문서, 화면 캡처)에 적지 않습니다.

   ```bash
   # Windows (PowerShell)
   Copy-Item .env.example .env
   # Mac, Linux
   cp .env.example .env
   ```

### 실행

```bash
bun dev
```

터미널에 `Ready`가 나오면 브라우저에서 [http://localhost:3000](http://localhost:3000)을 엽니다. 3000번 주소를 다른 프로그램이 쓰고 있으면 터미널에 적힌 다른 주소로 엽니다. 끝낼 때는 터미널에서 `Ctrl+C`를 누릅니다.

`.env`나 `app.config.ts`를 고친 뒤에는 서버를 끄고 다시 실행해야 반영됩니다. 코드를 고치지 않고 쓰기만 한다면 아래 "더블클릭으로 실행(배포본)"이 더 편합니다.

### 더블클릭으로 실행(배포본)

터미널 없이 폴더에서 파일을 두 번 눌러 쓰는 방법입니다. Windows 전용이고, 앱을 한 번 만들어 두었다가 켜기만 하므로 `bun dev`보다 빨리 켜집니다. 하나로 묶인 `.exe` 설치 파일은 아니고, 이 폴더 안의 실행 파일(`.bat`) 두 개를 씁니다.

| 파일 | 하는 일 |
|---|---|
| `start-app.bat` | 앱을 켜고 브라우저를 엽니다. 처음이거나 만들어 둔 앱이 없으면 먼저 만듭니다. |
| `rebuild-app.bat` | 코드가 바뀐 뒤 앱을 새로 만들어서 켭니다. |

쓰는 순서는 다음과 같습니다.

1. 위 "처음 한 번만 준비"에서 Bun 설치와 `.env`에 키 넣기까지 끝냅니다. `bun install`은 안 해도 됩니다. 처음 실행할 때 `start-app.bat`이 대신 합니다.
2. `start-app.bat`을 두 번 누릅니다. 처음 한 번은 부품 설치와 앱 만들기 때문에 몇 분 걸리고, 그다음부터는 몇 초면 켜집니다.
3. 검은 창에 "앱을 켭니다"가 나오고 잠시 뒤 브라우저에 [http://localhost:3000](http://localhost:3000)이 열립니다.
4. 다 썼으면 검은 창을 닫습니다. **창을 닫으면 앱도 꺼집니다.** 쓰는 동안은 창을 열어 둡니다(최소화는 괜찮습니다).

알아 둘 점은 다음과 같습니다.

- 이미 3000번 주소에서 앱이 돌고 있으면 새로 켜지 않고 브라우저만 엽니다.
- 앱 코드를 내려받아 새 버전으로 바꿨거나 직접 고쳤다면 `rebuild-app.bat`을 한 번 실행합니다. 안 하면 예전에 만들어 둔 앱이 그대로 뜹니다.
- `.env`나 `app.config.ts`를 고친 뒤에는 검은 창을 닫고 `rebuild-app.bat`으로 다시 켭니다.
- 바탕화면에서 바로 켜고 싶으면 `start-app.bat`을 오른쪽 버튼으로 눌러 "바로 가기 만들기"를 하고, 만들어진 바로 가기를 바탕화면으로 옮깁니다.
- Bun이 없거나 `.env`에 `GEMINI_API_KEY` 값이 없으면, 창에 한글로 이유를 알려 주고 멈춥니다.
- 시험용으로 브라우저를 열지 않으려면 명령 프롬프트에서 `set NO_BROWSER=1`을 먼저 실행한 뒤 `start-app.bat`을 실행합니다.

### 쓰는 방법

1. **링크 붙여넣기**: 시작 화면의 "유튜브 링크" 칸에 공개 영상 주소를 넣고 "변환 시작"을 누릅니다. 영상은 최대 60분까지 받습니다.
2. **읽기**: 앱이 영상을 두 번 따로 읽고 비교합니다. 영상 길이에 따라 몇 분에서 수십 분 걸리고, 화면에 진행 상황이 나옵니다. "중지"로 멈출 수 있습니다. 하루 한도나 일시 오류로 중간에 멈추면 1차 결과를 보관하므로, 같은 링크를 다시 넣으면 이어서 합니다.
3. **확인**: 두 읽기가 다르거나 영상이 모호하게 말한 곳만 카드로 나옵니다. 카드마다 영상 시점과 인용이 있으니 영상에서 확인하고 값을 고른 뒤 "문서 만들기"를 누릅니다.
4. **결과**: 전략 문서가 저장되고, S_Info 에이전트에게 붙여 넣을 요청문이 나옵니다. "요청 복사"로 복사해 붙여 넣습니다. 문서의 값마다 영상 시점이 붙어 있고, 영상에 없는 조건은 "영상에 없음"으로 남습니다.

### 파일이 저장되는 곳

| 위치 | 내용 |
|---|---|
| `output/<영상 ID>_<제목>.md` | 만들어진 전략 문서 |
| `output/_state/` | 이어 하기를 위해 보관한 읽기 결과 |
| `logs/events.jsonl` | 실행 기록. 출시 후 점검이 이 기록을 읽으므로 지우거나 고치지 않습니다 |

세 곳 모두 Git에는 올라가지 않습니다.

### 무료 키 한도

- 기본 모델 `gemini-4-hydrogen`은 무료 키로 하루 20번까지 요청할 수 있고, 영상 한 편에 적어도 3번(읽기 2, 비교 1)을 씁니다. 한도는 미국 서부 시간 자정에 초기화됩니다(한국 시간 겨울 17시, 여름 16시).
- 기본 모델이 과부하나 하루 한도로 거절하면 그 단계만 자동으로 `gemini-3.5-flash-lite`가 읽습니다. 이때는 확인 화면과 문서에 "대체 모델이 읽은 결과" 경고가 나오니, 영상 시점으로 더 꼼꼼히 확인합니다.
- 분당 한도에 걸리면 60초 기다렸다가 한 번 다시 요청합니다.

### 설정 바꾸기

모델 이름, 영상 최대 길이, 분당 한도 때 기다리는 시간은 `app.config.ts`에서 바꿉니다. 범위를 벗어난 값을 넣으면 앱이 켜질 때 알려 줍니다.

### 문제가 생겼을 때

| 증상 | 확인할 것 |
|---|---|
| "Gemini API 키나 모델 설정을 확인해 주세요" | `.env`의 `GEMINI_API_KEY`가 있는지, `app.config.ts` 값이 범위 안인지 확인하고 서버를 다시 실행합니다 |
| `start-app.bat` 창에 "[오류]"가 나오고 멈춤 | 창에 적힌 대로 Bun 설치 또는 `.env`의 `GEMINI_API_KEY`를 확인한 뒤 다시 실행합니다 |
| 코드를 고쳤는데 화면이 그대로임 | 배포본은 만들어 둔 앱을 켜는 것이라 `rebuild-app.bat`으로 새로 만들어야 반영됩니다 |
| 하루 한도 안내로 멈춤 | 한도가 풀린 뒤 같은 링크를 다시 넣으면 보관한 결과에서 이어 갑니다 |
| 잠시 응답하지 않는다는 안내 | 구글 서버가 붐빌 때 납니다. 잠시 뒤 같은 링크로 다시 시작합니다 |

## 스크립트

| 명령어 | 설명 |
|---|---|
| `bun dev` | 개발 서버 실행 |
| `bun run build` | 프로덕션 빌드 |
| `bun start` | 프로덕션 서버 실행 |
| `bun run lint` | ESLint 실행 |
| `bun run typecheck` | `tsc --noEmit` 타입 검사 |
| `bun run test` | Vitest 단위/컴포넌트 테스트 1회 실행 |
| `bun run test:watch` | Vitest watch 모드 |
| `bun run test:e2e` | Playwright E2E 테스트 실행 |

## 테스트

- **단위·컴포넌트**: Vitest + Testing Library. 설정은 `vitest.config.mts`, 매처와 cleanup은 `vitest.setup.ts`에 있습니다. 테스트 파일은 소스 옆에 `*.test.ts(x)`로 둡니다(`app/page.test.tsx`, `lib/utils.test.ts` 참고). `globals`를 켜지 않았으므로 `describe`/`it`/`expect`는 `vitest`에서 import 합니다.
- **E2E**: Playwright. 설정은 `playwright.config.ts`, 테스트는 `e2e/*.spec.ts`에 둡니다. `webServer`가 `bun run dev`를 자동으로 띄우므로 별도 서버 실행이 필요 없습니다.

E2E용 브라우저는 `bun install`이 함께 내려받습니다. `postinstall`의 `scripts/install-playwright-browser.ts`가 설치된 `@playwright/test` 버전에 맞는 Chromium을 받고, 이미 있으면 바로 끝납니다. CI와 Vercel에서는 건너뜁니다. 설치 중 실패했다는 경고가 나오면 직접 받습니다.

```bash
bunx playwright install chromium
```

브라우저가 이미 설치된 환경(예: Claude Code 원격 세션)에서는 내려받는 대신 실행 파일 경로를 지정할 수 있습니다.

```bash
PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium bun run test:e2e
```

`async` Server Component는 Vitest가 아직 지원하지 않으므로 E2E로 검증합니다.

- **런타임 검증(에이전트용)**: [agent-browser](https://github.com/vercel-labs/agent-browser). 에이전트가 `next-dev-loop` 스킬로 실행 중인 앱을 직접 조작해 변경을 확인할 때 씁니다. 프로젝트 의존성이 아니므로 한 번 전역으로 설치합니다.

```bash
npm i -g agent-browser
agent-browser install  # 설치된 Chrome이 없을 때만
```

## Claude Code 워크플로우

```mermaid
flowchart LR
    DP["define-product"] --> PRODUCT[/"PRODUCT.md"/]
    PRODUCT --> SI["shape-idea"]
    SI --> SPEC[/"docs/specs/&lt;slug&gt;/spec.md"/]
    SPEC --> IMP["implement"]
    IMP --> PR["pr"]
    FU[/"docs/follow-ups/*.md"/] --> RF["resolve-follow-ups"]
    RF --> PR
```

파이프라인 밖에서는 `project-knowledge`, `maintain-project-context`, `add-stack-context`, `build-prototype`, `explain-visually`, `tdd`, `llm-evals`가 각자의 조건에 따라 켜집니다. `project-knowledge`는 `GLOSSARY.md`, `docs/decisions/`, `docs/follow-ups/`에 다음 작업에서도 재사용할 지식과 후속 항목을 남깁니다. Git 작업은 `commit`, `pull`, `push`, `pr`, `merge`, `clean-branches`가 해당 요청에 맞춰 처리합니다.
