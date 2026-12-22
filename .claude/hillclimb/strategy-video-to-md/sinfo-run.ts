// 수용 기준 29(S_Info 노트 대조 점검) 실행기. 저장소 루트에서 실행한다(.env를 bun이 읽는다).
//   bun .claude/hillclimb/strategy-video-to-md/sinfo-run.ts [video-id ...]
// 앱의 변환 흐름(createJobs)을 실제 유튜브 링크로 그대로 돌리고, 결과를 sinfo/<영상>.txt 로 풀어 쓴다.
// 이미 끝난 영상은 다시 부르지 않는다. 하루 한도에 걸리면 멈춘다. 판정은 하지 않는다(대조는 사람이 한다).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";

import { settings } from "../../../app.config";
import { createGeminiReader } from "../../../lib/gemini";
import { createJobs } from "../../../lib/jobs";
import { createStorage } from "../../../lib/storage";
import type { Draft, DraftStrategy, Slot } from "../../../lib/types";

export const SINFO_VIDEOS = [
  { id: "J9W34SsEixc", note: "yt-007" },
  { id: "84MjwCUOp1I", note: "yt-006" },
  { id: "xlFppNtXdYk", note: "yt-005" },
  { id: "tsJUQeHQB0Q", note: "yt-004" },
] as const;

const out = path.join(import.meta.dirname, "sinfo");
const TEMPORARY_TRIES = 4;

function slotLines(title: string, slots: Slot[], draft: Draft): string[] {
  const lines: string[] = [];
  for (const slot of slots) {
    if (slot.kind === "none") continue;
    if (slot.kind === "agreed") {
      lines.push(`  [${title}] ${slot.label}: ${slot.entry.value}  (@${slot.entry.time}, ${slot.entry.source}) 두 읽기 일치`);
    } else {
      const item = draft.items.find((i) => i.id === slot.itemId)!;
      lines.push(
        `  [${title}] ${item.label}: 카드(${item.reason}) 1차=${item.first ?? "영상에 없음"} (@${item.time}) / 2차=${item.secondRead ?? "영상에 없음"}${item.secondTime ? ` (@${item.secondTime})` : ""}` +
          (item.interpretations.length ? ` / 해석 ${item.interpretations.join(" | ")}` : ""),
      );
    }
  }
  return lines;
}

export function dump(videoId: string, draft: Draft, durationSeconds: number | undefined, models: unknown): string {
  const lines = [`영상 ${videoId} / 길이 ${durationSeconds ?? "?"}초 / ${draft.title} / ${draft.channel}`, `사용 모델 ${JSON.stringify(models)}`, `확인 없이 들어간 값 ${draft.agreedCount}개, 확인 카드 ${draft.items.length}장`, ""];
  draft.strategies.forEach((strategy: DraftStrategy, index) => {
    lines.push(`전략 ${index + 1}: ${strategy.name}`);
    lines.push(...slotLines("조건", strategy.rules, draft));
    lines.push(...slotLines("기타", strategy.extras, draft));
    lines.push(...slotLines("수식", strategy.formulas, draft));
    lines.push(...slotLines("주장", strategy.claims, draft));
    lines.push("");
  });
  return lines.join("\n");
}

async function main() {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY가 없습니다. 저장소 루트에서 실행하세요.");
  const reader = createGeminiReader(new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }), settings);
  mkdirSync(out, { recursive: true });
  const wanted = process.argv.slice(2);

  for (const video of SINFO_VIDEOS) {
    if (wanted.length && !wanted.includes(video.id)) continue;
    const file = path.join(out, `${video.id}.txt`);
    if (existsSync(file)) continue;
    const storage = createStorage(path.join(out, "work", video.id));
    for (let attempt = 1; ; attempt++) {
      const jobs = createJobs({ reader, storage, settings });
      const started = jobs.start(`https://youtu.be/${video.id}`);
      if (!started.ok) {
        console.log(`${video.id}(${video.note}): 시작 거절 ${started.reason}`);
        break;
      }
      await jobs.settled(video.id);
      const view = jobs.view(video.id)!;
      if (view.phase === "review" || view.phase === "no_strategy") {
        const state = storage.loadState(video.id);
        const text = state?.draft
          ? dump(video.id, state.draft, view.durationSeconds, state.models)
          : `영상 ${video.id}: 전략을 찾지 못했습니다(${view.phase})`;
        writeFileSync(file, text, "utf8");
        console.log(`${video.id}(${video.note}): ${view.phase}, 카드 ${state?.draft?.items.length ?? 0}장, 전략 ${state?.draft?.strategies.length ?? 0}개`);
        break;
      }
      const kind = view.error?.kind ?? view.phase;
      console.log(`${video.id}(${video.note}): 멈춤 ${kind} / 단계 ${view.failedAt ?? "-"} / ${view.error?.message ?? ""}`.slice(0, 300));
      if (kind === "daily_quota") return console.log("하루 한도에 걸려 멈춥니다.");
      if (kind === "temporary" && attempt < TEMPORARY_TRIES) {
        await new Promise((resolve) => setTimeout(resolve, 5 * 60_000));
        continue;
      }
      break;
    }
  }
}

if (import.meta.main) await main();
