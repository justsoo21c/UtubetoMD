// 시험 실행기. 저장소 루트에서 실행한다(.env를 bun이 읽는다).
//   bun .claude/hillclimb/strategy-video-to-md/run.ts [case-id ...]
// 앱의 변환 흐름(createJobs)을 그대로 돌리고, 합성 영상만 유튜브 링크 대신 File API 파일을 보낸다.
// 이미 채점한 (영상, 회차)는 다시 부르지 않는다. 하루 한도에 걸리면 멈춘다.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";

import { settings as appSettings } from "../../../app.config";
import { createGeminiReader } from "../../../lib/gemini";
import { createJobs } from "../../../lib/jobs";
import type { VideoReader, VideoRef } from "../../../lib/reader";
import { createStorage } from "../../../lib/storage";
import { CASES, type Case } from "./cases";
import { grade } from "./grade";

const root = import.meta.dirname;
// 기본은 baseline. 코드를 고친 뒤 다시 돌릴 때는 RUN_NAME=v1 처럼 다른 폴더를 써서 기존 기록을 덮어쓰지 않는다.
const out = path.join(root, process.env.RUN_NAME ?? "baseline");
const results = path.join(out, "results.jsonl");
const errors = path.join(out, "errors.jsonl");
// RUN_MODELS=fallback: 모든 단계를 대체 모델로 처리한다(수용 기준 33, 대체 경로 시험). 기본은 앱 설정 그대로.
const settings =
  process.env.RUN_MODELS === "fallback"
    ? {
        ...appSettings,
        firstReadModel: appSettings.fallbackModel,
        secondReadModel: appSettings.fallbackModel,
        compareModel: appSettings.fallbackModel,
      }
    : appSettings;
const REP = 1;
const TEMPORARY_TRIES = 4;

const lines = (file: string) =>
  existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
const log = (file: string, row: unknown) => appendFileSync(file, `${JSON.stringify(row)}\n`, "utf8");

/** 합성 영상은 올려서 쓴다. 유튜브 영상은 앱이 만드는 링크를 그대로 쓴다. */
async function uploaded(ai: GoogleGenAI, testCase: Case): Promise<VideoRef | null> {
  if (testCase.slides.length === 0) return null;
  let file = await ai.files.upload({
    file: path.join(root, "media", `${testCase.id}.mp4`),
    config: { mimeType: "video/mp4" },
  });
  while (file.state === "PROCESSING") {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    file = await ai.files.get({ name: file.name! });
  }
  if (file.state !== "ACTIVE") throw new Error(`파일 준비 실패: ${file.state}`);
  return { uri: file.uri!, mimeType: "video/mp4" };
}

export async function runCase(testCase: Case, reader: VideoReader, folder: string) {
  const storage = createStorage(folder);
  const jobs = createJobs({ reader, storage, settings });
  const started = jobs.start(`https://youtu.be/${testCase.videoId}`);
  if (!started.ok) throw new Error(started.reason);
  await jobs.settled(testCase.videoId);
  const view = jobs.view(testCase.videoId)!;
  return { view, state: storage.loadState(testCase.videoId) };
}

async function main() {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY가 없습니다. 저장소 루트에서 실행하세요.");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const gemini = createGeminiReader(ai, settings);
  mkdirSync(path.join(out, "traces"), { recursive: true });

  const wanted = process.argv.slice(2);
  const done = new Set(lines(results).map((row) => `${row.prompt_id}#${row.rep}`));
  const todo = CASES.filter((c) => (wanted.length ? wanted.includes(c.id) : true) && !done.has(`${c.id}#${REP}`));

  for (const testCase of todo) {
    for (let attempt = 1; ; attempt++) {
      const at = new Date().toISOString();
      try {
        const file = await uploaded(ai, testCase);
        const reader: VideoReader = file
          ? {
              durationSeconds: (_video, signal, onWait) => gemini.durationSeconds(file, signal, onWait),
              read: (_video, pass, signal, onModel, onWait) => gemini.read(file, pass, signal, onModel, onWait),
              align: (first, second, signal, onModel, onWait) => gemini.align(first, second, signal, onModel, onWait),
            }
          : gemini;
        const { view, state } = await runCase(testCase, reader, path.join(out, "work", `${testCase.id}_rep${REP}`));

        if (view.phase !== "review" && view.phase !== "no_strategy") {
          const kind = view.error?.kind ?? view.phase;
          log(errors, { prompt_id: testCase.id, rep: REP, at, class: kind, failedAt: view.failedAt });
          if (kind === "daily_quota") return console.log("하루 한도에 걸려 멈춥니다.");
          if (kind === "temporary" && attempt < TEMPORARY_TRIES) {
            await new Promise((resolve) => setTimeout(resolve, 5 * 60_000));
            continue;
          }
          console.log(`${testCase.id}: 실패(${kind})`);
          break;
        }

        const draft = state?.draft ?? null;
        const graded = grade(testCase, draft);
        writeFileSync(path.join(out, "traces", `${testCase.id}_rep${REP}.json`), JSON.stringify(state, null, 2), "utf8");
        log(results, {
          prompt_id: testCase.id,
          rep: REP,
          tags: testCase.tags,
          status: view.phase,
          model: [settings.firstReadModel, settings.secondReadModel, settings.compareModel],
          // 단계마다 실제로 요청을 보낸 모델(대체 모델로 넘어갔는지 보려고 남긴다)
          usedModels: state?.models ?? null,
          at,
          durationSeconds: view.durationSeconds,
          passMs: view.passMs,
          grade: {
            missing: graded.missing.length,
            rules: graded.rules,
            silent_error_candidates: graded.candidates.length,
            cards: graded.cards,
          },
          checks: graded,
        });
        console.log(
          `${testCase.id}: 규칙 ${graded.rules} 중 빠짐 ${graded.missing.length}, 조용한 오류 후보 ${graded.candidates.length}, 카드 ${graded.cards}`,
        );
        break;
      } catch (error) {
        log(errors, { prompt_id: testCase.id, rep: REP, at, class: "runner", message: String(error).slice(0, 300) });
        console.log(`${testCase.id}: 실행 오류 ${String(error).slice(0, 200)}`);
        break;
      }
    }
  }
}

if (import.meta.main) await main();
