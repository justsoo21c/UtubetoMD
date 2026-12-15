// @vitest-environment node
import { describe, expect, test } from "vitest";

import { evaluate } from "@/docs/specs/strategy-video-to-md/post-release-check";
import type { LogEvent } from "@/lib/storage";

const release = new Date("2026-12-15T00:00:00Z");
const day = (n: number) => new Date(release.getTime() + n * 86_400_000).toISOString();
const saved = (id: string, n: number, hash = id): LogEvent => ({ type: "saved", videoId: id, file: `${id}.md`, hash, at: day(n) });
const copied = (id: string, n: number): LogEvent => ({ type: "copied", videoId: id, at: day(n) });
const hashOf = (file: string) => file.replace(".md", "");

describe("출시 후 점검 (출시 후 30일)", () => {
  test("요청을 복사한 문서가 3개 이상이고 80% 이상이 그대로면 합격이다", () => {
    const events = ["a", "b", "c"].flatMap((id) => [saved(id, 1), copied(id, 2)]).concat(saved("d", 3), copied("a", 4));
    expect(evaluate(events, hashOf, release)).toEqual({ documents: 4, copied: 3, unchanged: 3, passed: true });
  });

  test("저장 뒤 고친 문서가 많으면 불합격이다", () => {
    const events = ["a", "b", "c"].flatMap((id) => [saved(id, 1, id === "c" ? "old" : id), copied(id, 2)]);
    expect(evaluate(events, hashOf, release)).toMatchObject({ copied: 3, unchanged: 2, passed: false });
  });

  test("다시 변환한 문서는 마지막 저장과 비교한다", () => {
    const events = ["a", "b", "c"].flatMap((id) => [saved(id, 1, "old"), saved(id, 2), copied(id, 3)]);
    expect(evaluate(events, hashOf, release)).toMatchObject({ unchanged: 3, passed: true });
  });

  test("30일 밖의 기록과 복사가 2개뿐인 경우는 합격이 아니다", () => {
    const events = [saved("a", 1), copied("a", 1), saved("b", 2), copied("b", 2), saved("c", 31), copied("c", 31), saved("d", -1), copied("d", 40)];
    expect(evaluate(events, hashOf, release)).toEqual({ documents: 2, copied: 2, unchanged: 2, passed: false });
  });

  test("지워진 문서는 바뀐 것으로 본다", () => {
    expect(evaluate([saved("a", 1), copied("a", 1)], () => null, release)).toMatchObject({ copied: 1, unchanged: 0 });
  });
});
