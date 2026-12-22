# 과부하 때 자동 재시도가 하루 20번 한도를 빨리 쓸 수 있다

**Symptom**: 2026-12-15에 같은 영상의 2차 읽기가 과부하(503)로 여러 번 실패한 뒤, 하루 요청 한도에 걸렸다.

**Observed evidence**: 서버 기록 `429 Rate limit exceeded for model gemini-4-hydrogen (limit: 20 requests per day on Free Tier)`. 당시 `lib/gemini.ts`는 읽기와 비교 요청에 `maxRetries: 2`를 줬다. 지금은 `maxRetries: 0`이고, 과부하(503)는 같은 모델로 다시 보내지 않고 그 단계만 대체 모델로 넘어가며, 분당 한도에서만 한 번 기다렸다 다시 보낸다(2026-12-22 코드 확인). 성공하는 영상 한 편은 요청 3번(읽기 2, 비교 1)을 쓴다.

**Suspected cause**: 실패한 요청과 그 자동 재시도도 하루 요청 수에 들어간다(추정). 구글 문서(rate-limits, troubleshooting, api-errors)는 실패 요청의 집계 여부를 말하지 않는다. 다만 2026-12-17 17:05(KST)부터 다음 날 08:00까지는 태평양 시간 기준 같은 날이다(하루 한도는 태평양 자정, 겨울에는 한국 17시에 초기화). 이 사이에 성공한 요청은 3번뿐인데 429가 났다. 같은 구간에 실패한 읽기 시도가 8번 있었다. 그래서 실패 요청이 집계된다고 보는 것이 맞다. 한도는 모델마다 따로다(오류 문구 "for model gemini-4-hydrogen").

**What was tried**: 없음. 한도가 풀릴 때까지 기다린다.

**Proposed next step**: <https://aistudio.google.com/rate-limit> 의 사용량으로 실패 요청이 집계되는지 확인하고, 집계 여부만 확인한다. 재시도 줄이기는 이미 코드에 반영됐으므로 집계되더라도 `maxRetries`를 더 손볼 일은 없다. 확인되면 스펙 "남은 위험"의 해당 문장을 정리하고 이 파일을 지운다.
