// 읽기 한 번 단위 시험(수용 기준 38). 같은 영상을 N번 따로 읽고, 정답 규칙이 읽기 결과에 있는지 센다.
//   RUN_NAME=before bun .claude/hillclimb/strategy-video-to-md/read-eval.ts syn7-old-vs-new 4
// 저장소 루트에서 실행한다(.env를 bun이 읽는다). 모든 읽기를 대체 모델로 한다. 결과는 read-<RUN_NAME>/ 에 남긴다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";

import { settings as appSettings } from "../../../app.config";
import { RULE_FIELDS } from "../../../lib/types";
import { createGeminiReader } from "../../../lib/gemini";
import { CASES } from "./cases";

const root = import.meta.dirname;
const [caseId, count = "4"] = process.argv.slice(2);
const testCase = CASES.find((c) => c.id === caseId);
if (!testCase) throw new Error(`없는 시험 영상: ${caseId}`);
if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY가 없습니다. 저장소 루트에서 실행하세요.");

const settings = { ...appSettings, firstReadModel: appSettings.fallbackModel };
const out = path.join(root, `read-${process.env.RUN_NAME ?? "run"}`);
mkdirSync(out, { recursive: true });

const plain = (text: string) => text.normalize("NFKC").replace(/(\d),(?=\d{3})/g, "$1");
const numbersIn = (text: string) => new Set([...plain(text).matchAll(/\d+(?:\.\d+)?/g)].map(([n]) => Number(n)));

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const gemini = createGeminiReader(ai, settings);

let video: { uri: string; mimeType?: string };
if (testCase.slides.length) {
  let file = await ai.files.upload({ file: path.join(root, "media", `${testCase.id}.mp4`), config: { mimeType: "video/mp4" } });
  while (file.state === "PROCESSING") {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    file = await ai.files.get({ name: file.name! });
  }
  video = { uri: file.uri!, mimeType: "video/mp4" };
} else {
  video = { uri: `https://www.youtube.com/watch?v=${testCase.videoId}` };
}

const rows: unknown[] = [];
for (let n = 1; n <= Number(count); n++) {
  const saved = path.join(out, `${testCase.id}_${n}.json`);
  let reading: Awaited<ReturnType<typeof gemini.read>>;
  if (existsSync(saved)) {
    reading = JSON.parse(readFileSync(saved, "utf8")); // 이미 읽은 회차는 다시 부르지 않는다
  } else {
    for (let attempt = 1; ; attempt++) {
      try {
        reading = await gemini.read(video, 1, new AbortController().signal);
        break;
      } catch (error) {
        const temporary = (error as { kind?: string }).kind === "temporary";
        if (!temporary || attempt >= 5) throw error;
        console.log(`읽기 ${n}: 일시 오류, 2분 뒤 다시(${attempt}/5)`);
        await new Promise((resolve) => setTimeout(resolve, 120_000));
      }
    }
  }
  const entries = reading.strategies.flatMap((s) => [
    ...Object.entries(s.rules).map(([key, e]) => ({ label: RULE_FIELDS.find(([k]) => k === key)![1] as string, value: e!.value })),
    ...s.extras,
    ...s.formulas.map((e) => ({ label: "수식", value: e.value })),
    ...s.claims,
  ]);
  const rules = testCase.answer.flatMap((strategy) => strategy.rules);
  const missing = rules
    .filter(
      (rule) =>
        !entries.some((entry) => {
          const text = plain(`${entry.label} ${entry.value}`);
          const numbers = numbersIn(text);
          return (
            rule.numbers.every((x) => numbers.has(Number(x))) &&
            rule.words.every((group) => group.some((word) => text.toLowerCase().includes(plain(word).toLowerCase())))
          );
        }),
    )
    .map((rule) => rule.note);
  rows.push({ n, strategies: reading.strategies.map((s) => s.name), missing });
  writeFileSync(saved, JSON.stringify(reading, null, 2), "utf8");
  console.log(`읽기 ${n}: 전략 ${reading.strategies.length}개 [${reading.strategies.map((s) => s.name).join(" | ")}] 빠진 규칙 ${missing.length}${missing.length ? ` → ${missing.join(", ")}` : ""}`);
  await new Promise((resolve) => setTimeout(resolve, 20_000));
}
writeFileSync(path.join(out, `${testCase.id}_summary.json`), JSON.stringify(rows, null, 2), "utf8");
