// 출시 후 점검: 출시 후 정한 기간 동안 요청문까지 복사한 전략 문서가 기준 수 이상이고,
// 그중 기준 비율 이상이 저장 뒤 바뀌지 않았으면 합격. 기준은 app.config.ts에 있다.
//
// 실행: 저장소 폴더에서  bun docs/specs/strategy-video-to-md/post-release-check.ts [출시일 YYYY-MM-DD]
// 출시일을 적지 않으면 첫 저장 기록의 날짜를 출시일로 본다.
// 읽는 것: output/의 전략 문서, logs/events.jsonl의 저장 기록(저장 시점의 내용 지문)과 요청 복사 기록.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { checkSettings, settings } from "../../../app.config";
import { contentHash, createStorage, type LogEvent } from "../../../lib/storage";

const {
  postReleaseDays: PERIOD_DAYS,
  postReleaseMinCopied: MIN_COPIED,
  postReleaseMinUnchangedPercent,
} = checkSettings(settings);
const MIN_UNCHANGED_RATIO = postReleaseMinUnchangedPercent / 100;

export interface CheckResult {
  documents: number;
  copied: number;
  unchanged: number;
  passed: boolean;
}

export function evaluate(events: LogEvent[], hashOf: (file: string) => string | null, release: Date): CheckResult {
  const end = release.getTime() + PERIOD_DAYS * 86_400_000;
  const within = events.filter((event) => {
    const at = new Date(event.at).getTime();
    return at >= release.getTime() && at < end;
  });
  // 영상마다 마지막 저장을 기준으로 삼는다.
  const saved = new Map(within.flatMap((e) => (e.type === "saved" ? [[e.videoId, e] as const] : [])));
  const copiedIds = new Set(within.flatMap((e) => (e.type === "copied" && saved.has(e.videoId) ? [e.videoId] : [])));
  const unchanged = [...copiedIds].filter((id) => hashOf(saved.get(id)!.file) === saved.get(id)!.hash).length;
  return {
    documents: saved.size,
    copied: copiedIds.size,
    unchanged,
    passed: copiedIds.size >= MIN_COPIED && unchanged / copiedIds.size >= MIN_UNCHANGED_RATIO,
  };
}

function main() {
  const root = path.resolve(import.meta.dirname, "../../..");
  const storage = createStorage(root);
  const events = storage.readLog();
  const first = events.find((event) => event.type === "saved");
  const given = process.argv[2];
  if (!given && !first) {
    console.log("저장 기록이 없습니다.\n결과: 불합격");
    process.exit(1);
  }
  const release = new Date(given ? `${given}T00:00:00` : first!.at);
  const result = evaluate(
    events,
    (file) => {
      const full = path.join(storage.outputDir, file);
      return existsSync(full) ? contentHash(readFileSync(full, "utf8")) : null;
    },
    release,
  );
  const end = new Date(release.getTime() + PERIOD_DAYS * 86_400_000);
  const day = (date: Date) => date.toLocaleDateString("sv-SE");
  const ratio = result.copied ? Math.round((result.unchanged / result.copied) * 100) : 0;
  console.log(`기간: ${day(release)} ~ ${day(end)}${Date.now() < end.getTime() ? " (아직 끝나지 않음)" : ""}`);
  console.log(`기간 안 문서 수: ${result.documents}`);
  console.log(`요청 복사까지 한 문서 수: ${result.copied} (기준 ${MIN_COPIED} 이상)`);
  console.log(`저장 뒤 바뀌지 않은 비율: ${ratio}% (${result.unchanged}/${result.copied}, 기준 ${MIN_UNCHANGED_RATIO * 100}% 이상)`);
  console.log(`결과: ${result.passed ? "합격" : "불합격"}`);
  process.exit(result.passed ? 0 : 1);
}

if (import.meta.main) main();
