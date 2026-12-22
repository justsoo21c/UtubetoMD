# 영상 길이 오차 숫자가 설정이 아니라 코드에 박혀 있고, 두 곳이 서로 다르다

**Symptom**: 영상 길이를 가늠하는 오차가 두 곳에 다른 숫자로 박혀 있다. 길이 거절은 3%(`LENGTH_SLACK`), 영상 시점 검사는 5%에 5초이고 길이를 모를 때는 3600초다. 사장 지침의 "사장이 바꿀 값은 설정 파일에만, 코드에 숫자를 박지 않는다"를 어긴다.

**Observed evidence**: `lib/jobs.ts`의 `const LENGTH_SLACK = 1.03`, `lib/document.ts`의 `durationSeconds * 1.05 + 5 : 3600`. `app.config.ts`에는 `tokensPerSecond`만 있다. 2026-12-22 코드 리뷰에서 지적됐다.

**Suspected cause**: 길이를 토큰 수에서 추정해 오차가 생겨, 구현하면서 각 곳에 필요한 여유를 따로 넣었다.

**What was tried**: 없음. 지금 값으로 시험한 모든 영상(최장 50분 36초)이 통과했다.

**Proposed next step**: `tokensPerSecond` 옆에 길이 오차 비율을 설명과 범위 검사와 함께 `app.config.ts`로 옮기고, 길이 거절과 시점 검사가 같은 값을 쓰게 하는 테스트를 먼저 쓴다. 값이 하나로 합쳐지면 시점 검사 여유가 바뀌므로 사장에게 먼저 알린다.
