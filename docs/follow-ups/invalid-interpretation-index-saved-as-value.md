# 해석 번호에 숫자가 아닌 값을 보내면 함수 문자열이 규칙 값으로 저장된다

**Symptom**: 문서 저장 요청의 `interpretation` 선택에서 `index`가 문자열 `"constructor"`여도 검사를 통과해, `function Array() { [native code] }` 같은 글자가 규칙 값으로 문서에 들어갈 수 있다.

**Observed evidence**: `lib/review.ts`의 `decided()`는 `item.interpretations[decision.index] !== undefined`만 본다. 2026-12-22 `bun -e`로 `["a","b"]["constructor"] !== undefined`가 `true`임을 확인했다. 문서 저장 API가 `decisions`의 내용을 따로 검사하지 않는다는 점은 코드 리뷰에서 지적됐고 요청을 직접 보내 재현하지는 않았다. 이 앱 화면은 항상 숫자를 보낸다.

**Suspected cause**: `index`가 0 이상의 정수인지 보지 않고, API가 `choice`별 필드 모양을 검사하지 않는다.

**What was tried**: 없음. 이 PC에서 직접 요청을 보내야만 나오는 경로라 고치지 않았다.

**Proposed next step**: `Number.isInteger(decision.index) && decision.index >= 0`을 `decided()`에 더하고, 문자열 `index`가 거절되는 테스트를 먼저 쓴다.
