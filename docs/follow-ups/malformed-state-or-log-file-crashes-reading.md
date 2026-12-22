# 쓰다 끊긴 기록 줄이나 모양이 다른 옛 상태 파일이 있으면 화면과 점검 스크립트가 터진다

**Symptom**: `logs/events.jsonl`에 반쪽 줄이 남으면 출시 후 점검 스크립트가 `SyntaxError`로 멈춘다. 모양이 다른 옛 `output/_state/<id>.json`이 있으면 확인 화면을 만들다 `draft.items`에서 예외가 나 GET이 500이 된다.

**Observed evidence**: `lib/storage.ts`의 `readLog`는 줄마다 `JSON.parse`하고 예외를 잡지 않는다. `loadState`는 파싱만 하고 필수 필드를 확인하지 않는다. 2026-12-22 코드 리뷰에서 지적됐고 깨진 파일로 재현하지는 않았다.

**Suspected cause**: 파일 내용을 믿고 읽는다. 꺼짐이나 앱 버전 변경으로 모양이 어긋나는 경우를 생각하지 않았다.

**What was tried**: 없음. 실행 기록은 지우거나 덮어쓰지 않는다는 규칙 때문에 깨진 파일을 고치지도 않았다.

**Proposed next step**: 깨진 줄을 건너뛰고 건너뛴 개수를 알리는 테스트와 `draft.items` 같은 필수 필드가 없는 상태를 null로 보는 테스트를 먼저 쓰고, `readLog`와 `loadState`를 고친다.
