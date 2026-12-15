# 과부하 때 자동 재시도가 하루 20번 한도를 빨리 쓸 수 있다

**Symptom**: 2026-12-15에 같은 영상의 2차 읽기가 과부하(503)로 여러 번 실패한 뒤, 하루 요청 한도에 걸렸다.

**Observed evidence**: 서버 기록 `429 Rate limit exceeded for model gemini-4-hydrogen (limit: 20 requests per day on Free Tier)`. `lib/gemini.ts`는 읽기와 비교 요청에 `maxRetries: 2`를 준다. 성공하는 영상 한 편은 요청 3번(읽기 2, 비교 1)을 쓴다.

**Suspected cause**: 실패한 요청과 그 자동 재시도도 하루 요청 수에 들어간다(추정). 구글 문서나 사용량 화면으로 확인하지 않았다.

**What was tried**: 없음. 한도가 풀릴 때까지 기다린다.

**Proposed next step**: <https://aistudio.google.com/rate-limit> 의 사용량으로 실패 요청이 집계되는지 확인하고, 집계되면 `maxRetries`를 낮추거나 과부하 때는 재시도하지 않게 한다.
