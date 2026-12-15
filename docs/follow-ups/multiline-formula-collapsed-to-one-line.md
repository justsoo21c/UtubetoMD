# 여러 줄 수식이 문서에서 한 줄로 합쳐진다

**Symptom**: 읽은 수식에 줄바꿈이 있으면 전략 문서의 수식 칸에는 공백으로 이어 붙인 한 줄로 저장된다.

**Observed evidence**: `lib/document.ts`의 `strategySection`이 수식 값에 `oneLine`을 적용한다. 2026-12-15 코드 리뷰에서 확인했고, 실제 영상에서 여러 줄 수식이 나온 적은 아직 없다.

**Suspected cause**: 표 칸과 목록에 쓰는 한 줄 변환을 코드 블록에도 그대로 썼다.

**What was tried**: 없음.

**Proposed next step**: 두 줄 수식이 코드 블록에 두 줄로 남는 테스트를 쓰고, 영상 시점을 첫 줄에 붙일지 정한다.
