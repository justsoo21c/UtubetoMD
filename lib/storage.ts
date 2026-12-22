import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { isVideoId } from "@/lib/youtube-url";
import type { Draft, Reading, Step, StepModels } from "@/lib/types";

export interface JobState {
  videoId: string;
  durationSeconds?: number;
  reading1?: Reading;
  reading2?: Reading;
  draft?: Draft;
  /** 단계마다 마지막으로 요청을 보낸 모델. 이어 할 때 1차 읽기의 모델을 알려면 보관해야 한다. */
  models?: StepModels;
  /** 기본 모델 대신 대체 모델이 처리한 단계 */
  fellBack?: Step[];
}

export type LogEvent =
  | { type: "saved"; videoId: string; file: string; hash: string; at: string }
  | { type: "copied"; videoId: string; at: string }
  | { type: "rejected_too_long"; videoId: string; durationSeconds: number; at: string };

export interface Storage {
  outputDir: string;
  loadState(videoId: string): JobState | null;
  saveState(state: JobState): void;
  clearState(videoId: string): void;
  saveDocument(videoId: string, title: string, markdown: string): { path: string; file: string; hash: string };
  /** output에 이 영상의 전략 문서가 있으면 파일 이름·경로와 지금 들어 있는 내용(직접 고친 것 포함). 없으면 null */
  readDocument(videoId: string): { file: string; path: string; markdown: string } | null;
  appendLog(event: LogEvent): void;
  readLog(): LogEvent[];
}

export const contentHash = (text: string) => createHash("sha256").update(text).digest("hex");

/** 파일 이름에 쓸 수 있는 글자만 남긴다. */
const slug = (title: string) =>
  title
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");

/** 앱이 쓰는 곳은 이 폴더의 output과 logs뿐이다. */
export function createStorage(root: string): Storage {
  const outputDir = path.join(root, "output");
  const stateDir = path.join(outputDir, "_state");
  const logFile = path.join(root, "logs", "events.jsonl");

  const checked = (videoId: string) => {
    if (!isVideoId(videoId)) throw new Error("영상 ID가 올바르지 않습니다.");
    return videoId;
  };
  const statePath = (videoId: string) => path.join(stateDir, `${checked(videoId)}.json`);

  /** output에 있는 이 영상의 문서 파일 이름. 영상 ID로 시작하는 .md 파일이다. */
  const documentFile = (videoId: string) => {
    const prefix = `${checked(videoId)}_`;
    if (!existsSync(outputDir)) return null;
    return (
      readdirSync(outputDir).find(
        (name) => name.endsWith(".md") && (name.startsWith(prefix) || name === `${videoId}.md`),
      ) ?? null
    );
  };

  // 쓰다가 꺼져도 반쪽짜리 파일이 남지 않게 임시 파일에 쓴 뒤 바꿔 넣는다.
  function write(file: string, content: string) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, content, "utf8");
    renameSync(`${file}.tmp`, file);
  }

  return {
    outputDir,

    loadState(videoId) {
      const file = statePath(videoId);
      if (!existsSync(file)) return null;
      try {
        return JSON.parse(readFileSync(file, "utf8")) as JobState;
      } catch {
        return null;
      }
    },
    saveState(state) {
      write(statePath(state.videoId), JSON.stringify(state));
    },
    clearState(videoId) {
      rmSync(statePath(videoId), { force: true });
    },

    saveDocument(videoId, title, markdown) {
      mkdirSync(outputDir, { recursive: true });
      // 같은 영상은 처음 저장한 이름을 계속 쓴다.
      const file = documentFile(videoId) ?? (slug(title) ? `${videoId}_${slug(title)}.md` : `${videoId}.md`);
      const full = path.join(outputDir, file);
      write(full, markdown);
      return { path: full, file, hash: contentHash(markdown) };
    },

    readDocument(videoId) {
      const file = documentFile(videoId);
      if (!file) return null;
      const full = path.join(outputDir, file);
      return { file, path: full, markdown: readFileSync(full, "utf8") };
    },

    appendLog(event) {
      mkdirSync(path.dirname(logFile), { recursive: true });
      appendFileSync(logFile, `${JSON.stringify(event)}\n`, "utf8");
    },
    readLog() {
      if (!existsSync(logFile)) return [];
      return readFileSync(logFile, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as LogEvent);
    },
  };
}
