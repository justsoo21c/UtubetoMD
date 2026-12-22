# 출시 후 점검 스크립트가 잘못된 출시일을 받으면 "불합격"이라고 한다

**Symptom**: 출시일을 `2026/12/22`나 `2026-13-01`처럼 잘못 적어 실행하면 입력 오류라는 말 없이 "기간: Invalid Date … 문서 0 … 불합격"이 나온다. 기록이 충분해도 불합격으로 보여 사장이 출시 결과를 잘못 판단할 수 있다.

**Observed evidence**: `docs/specs/strategy-video-to-md/post-release-check.ts`는 `new Date(`${given}T00:00:00`)`를 그대로 쓴다. 2026-12-22 `new Date("2026-13-01T00:00:00").getTime()`이 `NaN`임을 확인했다. 스크립트 전체 실행은 하지 않았다.

**Suspected cause**: 인자를 검증하지 않아 기간 비교가 모두 거짓이 된다.

**What was tried**: 없음. 출시 후 점검은 출시한 뒤에야 쓴다.

**Proposed next step**: `Number.isNaN(release.getTime())`이면 "출시일 형식은 YYYY-MM-DD"를 알리고 종료 코드 2로 끝내게 하고, 잘못된 날짜가 불합격이 아니라 입력 오류가 되는 테스트를 먼저 쓴다.
