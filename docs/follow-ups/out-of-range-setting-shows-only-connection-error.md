# 설정값이 범위를 벗어나면 화면에 "연결하지 못했습니다"만 뜬다

**Symptom**: `app.config.ts`에 범위 밖 값을 넣으면 화면에는 "앱 서버에 연결하지 못했습니다"만 보이고, 어느 값이 왜 틀렸는지는 알 수 없다.

**Observed evidence**: `lib/app.ts`가 첫 요청 때 `checkSettings`를 부르고, 던진 오류는 500 응답이 된다. `components/converter.tsx`의 `call`은 JSON이 아닌 응답을 연결 실패 문구로 바꾼다. 2026-12-15 코드 리뷰에서 확인했고 화면 재현은 하지 않았다.

**Suspected cause**: API 경로가 설정 오류를 JSON `reason`으로 돌려주지 않는다.

**What was tried**: 없음. 정확한 문구는 `bun run dev`를 켠 터미널에 남는다.

**Proposed next step**: `POST /api/jobs`가 설정 검사 오류 문구를 `reason`으로 돌려주는 테스트를 쓰고 고친다.
