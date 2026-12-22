# BOM이 붙은 채 저장된 문서를 "기존 문서 보기"로 열면 머리 정보가 사라지고 머리가 본문처럼 보인다

**Symptom**: 사장이 문서를 직접 고친 뒤 UTF-8 BOM(맨 앞 보이지 않는 표시)이 붙게 저장하면, "기존 문서 보기"에서 변환 날짜, 채널, 길이, 확인 개수가 비고 머리의 `---` 블록이 미리보기 본문에 그대로 나온다.

**Observed evidence**: `lib/document.ts`의 `parseDocumentHeader`와 `components/document-screen.tsx`의 머리 제거는 둘 다 `^---\n`으로 시작하는 줄만 머리로 본다. BOM이 있으면 첫 글자가 `---`가 아니라서 맞지 않는다. 2026-12-22 코드 리뷰(high)에서 지적됐고, 실제 BOM 파일로 재현하지는 않았다. 윈도우 메모장은 기본이 BOM 없는 저장이라 흔하지 않은 경우로 보았다.

**Suspected cause**: 줄바꿈(CRLF)은 `openExisting`에서 맞추지만 BOM은 맞추지 않는다.

**What was tried**: 없음. 기능 자체(문서 열기, 요청 복사)는 동작하고 보이는 정보만 줄어든다.

**Proposed next step**: BOM이 붙은 문서로 날짜와 개수를 읽는지 확인하는 테스트를 `lib/jobs.test.ts`의 "기존 문서 보기" 묶음에 먼저 쓰고, `openExisting`의 줄바꿈 정리 줄에서 맨 앞 `﻿`도 함께 지운다.
