# 저장된 문서 파일을 읽다 실패하면 "서버에 연결하지 못했습니다"로 보이거나 영문 시스템 문구가 그대로 나온다

**Symptom**: `output\`의 문서 파일이 다른 프로그램(편집기, 동기화 프로그램)에 잠겨 읽기 실패(EBUSY, EPERM 등)하면, "변환 시작"을 눌렀을 때 서버가 500을 돌려주고 화면은 "앱 서버에 연결하지 못했습니다"라고 알려 실제 원인과 다르다. 그 영상은 시작도 못 한다. "기존 문서 보기"는 같은 실패를 404로 바꿔 영문 시스템 문구를 그대로 보인다.

**Observed evidence**: `lib/jobs.ts`의 `start()`는 `storage.readDocument()`를 try/catch 없이 부르고, `app/api/jobs/[videoId]/existing/route.ts`는 모든 예외를 404와 `error.message`로 바꾼다. 2026-12-22 코드 리뷰(high)에서 지적됐고, 파일을 실제로 잠가서 재현하지는 않았다.

**Suspected cause**: 파일 읽기 실패를 "문서 없음"과 "읽기 실패"로 나누지 않았다. 앱의 다른 저장소 읽기(`loadState`, `readLog`)도 같은 방식이라 같은 뿌리다(`malformed-state-or-log-file-crashes-reading.md` 참고).

**What was tried**: 없음. 문서가 정말 없는 경우는 일부러 예외 없이 `null`로 다루고 있어, 읽기 실패만 따로 처리하면 된다.

**Proposed next step**: `readDocument`가 던진 예외를 `start()`에서 잡아 "저장된 문서를 읽지 못했습니다. 다른 프로그램에서 열려 있는지 확인해 주세요." 같은 고정 한글 문구로 돌려주는 테스트(깨진 읽기를 흉내 낸 저장소)를 먼저 쓰고, `existing` 경로도 고정 문구를 쓰게 고친다.
