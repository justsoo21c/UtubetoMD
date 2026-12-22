// 두 단계 읽기 사전 시험: "전략 목록만 뽑게 하면 전략이 덜 빠지는가". 앱 코드는 바꾸지 않는다.
//   RUN_NAME=a bun .claude/hillclimb/strategy-video-to-md/list-eval.ts <시험영상 id 또는 yt:<유튜브 id>> [횟수]
// 저장소 루트에서 실행한다(.env를 bun이 읽는다). 대체 모델(gemini-3.5-flash-lite)로 읽는다. 결과는 list-<RUN_NAME>/ 에 남긴다.
// 이미 받은 회차는 다시 부르지 않는다. 하루 한도에 걸리면 멈춘다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";

import { settings } from "../../../app.config";
import { CASES } from "./cases";

const root = import.meta.dirname;
const [target, count = "2"] = process.argv.slice(2);
if (!target) throw new Error("시험 영상 id 또는 yt:<유튜브 id>를 주세요.");
if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY가 없습니다. 저장소 루트에서 실행하세요.");

const MODEL = settings.fallbackModel;
const out = path.join(root, `list-${process.env.RUN_NAME ?? "run"}`);
mkdirSync(out, { recursive: true });

const LIST_PROMPT = `이 영상에 나오는 투자 전략을 빠짐없이 목록으로 적어라. 영상의 처음부터 끝까지 본다. 여기서는 전략의 이름과 한 줄 설명만 적고, 규칙의 숫자는 자세히 읽지 않는다.

- 매매 규칙이 서로 다른 것은 각각 하나의 전략이다. 개선판이나 새 방식은 기존 방식과 따로 적는다.
- "지금까지 쓰던 방식", "기존 방식"이 영상에서 설명되거나 성과 표에 나오면 그것도 하나의 전략이다.
- 앞 전략에 조건이나 자산을 덧붙여 만든 전략은 따로 적는다.
- 영상이 여러 가지를 한꺼번에 말해도 규칙이 다르면 나눈다.
- 비교 기준으로만 나온 단순 보유(예: 한 종목이나 지수를 그냥 들고 있는 것)는 전략이 아니다.
- 매매 규칙 없이 종목 추천이나 시장 전망만 하는 내용은 전략이 아니다. 전략이 하나도 없으면 빈 배열로 둔다.
- name은 짧은 한국어 이름, summary는 어떤 규칙인지 영상이 말한 것만 한 문장으로, time은 그 전략이 처음 나오는 영상 시점이다. 반드시 MM:SS 형식으로 적는다(1시간이면 60:00).`;

const string = { type: "string" };
const SCHEMA = {
  type: "object",
  properties: {
    strategies: {
      type: "array",
      items: {
        type: "object",
        properties: { name: string, summary: string, time: { type: "string", description: "MM:SS" } },
        required: ["name", "summary", "time"],
      },
    },
  },
  required: ["strategies"],
};

interface Listed {
  name: string;
  summary: string;
  time: string;
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const testCase = CASES.find((c) => c.id === target);
let video: { uri: string; mimeType?: string };
if (testCase?.slides.length) {
  let file = await ai.files.upload({ file: path.join(root, "media", `${testCase.id}.mp4`), config: { mimeType: "video/mp4" } });
  while (file.state === "PROCESSING") {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    file = await ai.files.get({ name: file.name! });
  }
  video = { uri: file.uri!, mimeType: "video/mp4" };
} else {
  const id = testCase ? testCase.videoId : target.replace(/^yt:/, "");
  video = { uri: `https://www.youtube.com/watch?v=${id}` };
}
const name = testCase ? testCase.id : target.replace(/^yt:/, "");

/** 영상 1개에 요청 1번. 앱의 읽기와 같은 호출 방식(스트림, 같은 영상 설정)이다. */
async function listOnce(): Promise<Listed[]> {
  const stream = await ai.interactions.create(
    {
      model: MODEL,
      store: false,
      stream: true,
      input: [
        { type: "video", uri: video.uri, ...(video.mimeType ? { mime_type: video.mimeType } : {}), resolution: "high", processing: "static" },
        { type: "text", text: LIST_PROMPT },
      ] as never,
      response_format: { type: "text", mime_type: "application/json", schema: SCHEMA as never },
    },
    { signal: AbortSignal.timeout(settings.readTimeoutMinutes * 60_000), maxRetries: 0 },
  );
  let text = "";
  let status = "";
  for await (const event of stream as unknown as AsyncIterable<{ event_type: string; delta?: { type?: string; text?: string }; interaction?: { status?: string } }>) {
    if (event.event_type === "step.delta" && event.delta?.type === "text") text += event.delta.text ?? "";
    else if (event.event_type === "interaction.completed") status = event.interaction?.status ?? "";
  }
  if (status !== "completed") throw new Error(`응답이 끝나지 않았습니다(${status || "끊김"})`);
  return (JSON.parse(text) as { strategies: Listed[] }).strategies;
}

for (let n = 1; n <= Number(count); n++) {
  const saved = path.join(out, `${name}_${n}.json`);
  let listed: Listed[];
  if (existsSync(saved)) {
    listed = JSON.parse(readFileSync(saved, "utf8"));
  } else {
    for (let attempt = 1; ; attempt++) {
      try {
        listed = await listOnce();
        break;
      } catch (error) {
        const message = String(error);
        if (/RESOURCE_EXHAUSTED|429/.test(message) && !/minute|분당/i.test(message)) {
          console.log(`하루 한도에 걸려 멈춥니다: ${message.slice(0, 160)}`);
          process.exit(0);
        }
        if (attempt >= 5) throw error;
        console.log(`목록 ${n}: 오류, 2분 뒤 다시(${attempt}/5) ${message.slice(0, 120)}`);
        await new Promise((resolve) => setTimeout(resolve, 120_000));
      }
    }
    writeFileSync(saved, JSON.stringify(listed, null, 2), "utf8");
    await new Promise((resolve) => setTimeout(resolve, 20_000));
  }
  console.log(`${name} 목록 ${n}: ${listed.length}개`);
  for (const item of listed) console.log(`  - ${item.name} (@${item.time}) ${item.summary}`);
}
