// 서버에서 하나만 만들어 쓰는 것들. 진행 중인 작업이 여기에 남는다.
import { GoogleGenAI } from "@google/genai";

import { checkSettings, settings } from "@/app.config";
import { createGeminiReader } from "@/lib/gemini";
import { createJobs, type Jobs } from "@/lib/jobs";
import { ReadError, type VideoReader } from "@/lib/reader";
import { createStorage, type Storage } from "@/lib/storage";

interface App {
  jobs: Jobs;
  storage: Storage;
}

const missingKey = async (): Promise<never> => {
  throw new ReadError("config", "GEMINI_API_KEY가 없습니다");
};

function create(): App {
  checkSettings(settings);
  const apiKey = process.env.GEMINI_API_KEY;
  const reader: VideoReader = apiKey
    ? createGeminiReader(new GoogleGenAI({ apiKey }), settings)
    : { durationSeconds: missingKey, read: missingKey, align: missingKey };
  const storage = createStorage(process.cwd());
  return { storage, jobs: createJobs({ reader, storage, settings }) };
}

// 개발 중 코드를 다시 불러와도 진행 중인 작업을 잃지 않게 전역에 둔다.
const holder = globalThis as typeof globalThis & { utubetomd?: App };

export function getApp(): App {
  return (holder.utubetomd ??= create());
}
