// 채점기와 실행 흐름 점검. Gemini를 부르지 않는다.
//   bun .claude/hillclimb/strategy-video-to-md/check-grader.ts
// 정답 읽기 → 빠짐 0, 빈 읽기 → 모두 빠짐, 일부러 틀린 읽기 → 후보로 잡힘.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import type { VideoReader } from "../../../lib/reader";
import { RULE_FIELDS, type Reading } from "../../../lib/types";
import { CASES, type Case } from "./cases";
import { grade } from "./grade";
import { runCase } from "./run";

const entry = (value: string) => ({ value, time: "00:10", source: "speech" as const });

const reference = (testCase: Case): Reading => ({
  title: testCase.id,
  channel: "",
  strategies: testCase.answer.map((strategy, i) => ({
    name: `전략 ${i}`,
    rules: {},
    extras: strategy.rules.map((rule, j) => ({
      ...entry([...rule.numbers, ...rule.words.map((group) => group[0])].join(" ") || rule.note),
      label: `규칙 ${j}`,
    })),
    formulas: [],
    claims: [],
  })),
});

const fake = (reading: Reading): VideoReader => ({
  durationSeconds: async () => 100,
  read: async () => structuredClone(reading),
  align: async (first) => ({
    strategies: first.strategies.map((s, i) => ({
      first: i,
      second: i,
      rules: Object.fromEntries(RULE_FIELDS.map(([key]) => [key, true])),
      extras: s.extras.map((_, j) => ({ first: j, second: j, same: true })),
      formulas: [],
      claims: [],
    })),
  }),
});

async function draftOf(testCase: Case, reading: Reading) {
  const folder = mkdtempSync(path.join(tmpdir(), "eval-check-"));
  try {
    const { state } = await runCase(testCase, fake(reading), folder);
    return state?.draft ?? null;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

let failed = 0;
const expect = (name: string, ok: boolean) => {
  if (!ok) failed++;
  console.log(`${ok ? "통과" : "실패"} ${name}`);
};

for (const testCase of CASES) {
  const right = grade(testCase, await draftOf(testCase, reference(testCase)));
  expect(`${testCase.id} 정답 → 빠짐 0, 후보 0`, right.missing.length === 0 && right.candidates.length === 0);
  const empty = grade(testCase, await draftOf(testCase, { title: "", channel: "", strategies: [] }));
  expect(`${testCase.id} 빈 읽기 → 모두 빠짐`, empty.missing.length === empty.rules);
}

const smallcap = CASES.find((c) => c.id === "syn2-smallcap-quant")!;
const wrong = reference(smallcap);
wrong.strategies[0].rules.cost = entry("편도 0.2%");
wrong.strategies[0].extras.push({ ...entry("부채비율 999% 이하"), label: "지어낸 조건" });
const caught = grade(smallcap, await draftOf(smallcap, wrong));
expect("지어낸 비용과 숫자 → 후보 2건 이상", caught.candidates.length >= 2);

process.exit(failed ? 1 : 0);
