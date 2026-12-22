// 두 단계 읽기 사전 시험 2: "전략 목록을 주고 규칙을 읽게 하면 값이 틀리거나 지어내는가". 앱 코드는 바꾸지 않는다.
//   RUN_NAME=a bun .claude/hillclimb/strategy-video-to-md/detail-eval.ts read <대상> [횟수]
//   bun .claude/hillclimb/strategy-video-to-md/detail-eval.ts score <시험영상 id> <읽기 json 파일들...>   (기준선 채점)
// 앱의 읽기(createGeminiReader.read)를 그대로 쓰고, 서버로 나가는 요청에서 읽기 지시문의 "전략 나누기" 부분만 목록으로 바꾼다.
// 목록에는 영상에 없는 가짜 전략(미끼)을 하나 섞어, 모델이 없는 전략의 규칙을 지어내는지 본다.
// 저장소 루트에서 실행한다(.env를 bun이 읽는다). 대체 모델로 읽는다. 결과는 detail-<RUN_NAME>/ 에 남기고, 받은 회차는 다시 부르지 않는다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";

import { settings as appSettings } from "../../../app.config";
import { createGeminiReader } from "../../../lib/gemini";
import { RULE_FIELDS, type Reading } from "../../../lib/types";
import { CASES } from "./cases";

const root = import.meta.dirname;

interface Listed {
  name: string;
  summary: string;
  time: string;
  /** 영상에 없는 가짜 전략 */
  decoy?: boolean;
}

// 합쳐진 목록은 앞선 목록 시험(list-a/)의 결과를 사람이 합쳐 옮겼다. 존버는 사장 결정(수치를 담지 않음)에 따라 뺐다.
const MERGED: Record<string, Listed[]> = {
  "syn7-old-vs-new": [
    { name: "기존 단기 모멘텀 전략", summary: "코스닥 시가총액 상위 100종목 중 최근 5일 상승률 상위 4종목을 사서 5일마다 바꾸는 기존 방식", time: "00:13" },
    { name: "새 단기 모멘텀 전략", summary: "최근 20일 상승률 상위 4종목을 사서 3일마다 바꾸는 새 방식", time: "00:24" },
    { name: "RSI 과매도 반등 전략", summary: "RSI가 30 아래로 내려가면 사고 70 위로 오르면 파는 전략", time: "02:00", decoy: true },
  ],
  "syn8-old-vs-new-long": [
    { name: "전략 1: 지수 추세", summary: "코스피 200 ETF를 들고 있다가 지수가 200일 이동평균 아래로 내려가면 판다", time: "00:27" },
    { name: "전략 2: 주식과 국채", summary: "지수가 100일선 위면 주식, 아니면 국채를 보유한다", time: "00:52" },
    { name: "전략 3: 금 추가", summary: "전략 2에 금 ETF를 추가해 주식, 국채, 금 ETF를 3분의 1씩 담는다", time: "01:18" },
    { name: "섹터 모멘텀 기존 방식", summary: "섹터 ETF 10종 가운데 최근 10일 수익률이 높은 3개를 사서 10일마다 바꾼다", time: "02:01" },
    { name: "섹터 모멘텀 개선한 방식", summary: "최근 30일 수익률 상위 2개를 사서 4일마다 교체한다", time: "02:29" },
    { name: "볼린저 밴드 돌파 전략", summary: "주가가 볼린저 밴드 상단을 돌파하면 사고 중심선 아래로 내려가면 파는 전략", time: "02:50", decoy: true },
  ],
  "real-FTeWElC_TN4": [
    { name: "코인 가치투자", summary: "저평가되거나 무관심한 자산 중에서 수익이 늘어나는 코인에 가치투자를 한다", time: "00:09" },
    { name: "비트코인 + 120일 선", summary: "비트코인이 120일 선 위에 있을 때만 보유한다", time: "09:03" },
    { name: "알트 + 비트120일선", summary: "알트코인을 비트코인이 120일 선 위에 있을 때만 보유한다", time: "09:32" },
    { name: "알트 + 비트120 + 자체50", summary: "알트코인을 비트코인이 120일 선 위에 있고 자체 50일 선 위에 있을 때만 보유한다", time: "09:44" },
    { name: "알트코인 듀얼모멘텀 기존", summary: "비트코인이 120일 선 위이면 최근 7일 동안 가장 많이 오른 3개 알트코인을 매수해 7일 보유 후 반복한다", time: "10:41" },
    { name: "알트코인 듀얼모멘텀 업그레이드", summary: "비트코인이 120일 선 위이면 최근 14일 동안 가장 많이 오른 알트코인을 매수해 3일 보유 후 반복한다", time: "11:57" },
    { name: "변동성 돌파 전략", summary: "전날 변동 폭의 절반을 넘으면 사서 다음 날 판다", time: "07:00", decoy: true },
  ],
  "yt:84MjwCUOp1I": [
    { name: "소형주 저평가 성장 퀀트", summary: "한국 주식 중 시가총액 하위 20% 소형주 안에서 저평가 및 성장 지표 순위를 매겨 상위 20개 기업에 투자한다", time: "01:05" },
    { name: "자산배분 퀀트", summary: "주식 35%, 채권 50%, 금 15% 비중으로 자산을 배분하고 미국과 한국에 반반씩 분산한다", time: "03:36" },
    { name: "5월 10월 매도(Sell in May) 전략", summary: "11월부터 4월까지는 주식을 보유하고 5월부터 10월까지는 주식 비중을 줄이는 계절성 전략", time: "08:21" },
    { name: "정적 자산배분", summary: "주식 20%, 채권 65%, 금 15%의 비중을 6개월 동안 고정하여 유지한다", time: "10:18" },
    { name: "동적 자산배분", summary: "최근에 잘 나간 자산은 사고 못 나간 자산은 파는 모멘텀 전략을 활용한다", time: "10:32" },
    { name: "단기 전략", summary: "스마트한 초고수를 따라하거나 반대로 행동하는 등 단기 시장 지표나 심리를 활용한다", time: "11:47" },
  ],
  "yt:J9W34SsEixc": [
    { name: "엄마 전략", summary: "한국 주식을 기본 필터로 거른 뒤 PER과 PBR이 낮고 영업이익과 매출총이익이 성장하는 기업 20개를 분기별로 바꾼다", time: "03:31" },
    { name: "5~10월·11~4월 자산배분", summary: "5~10월에는 주식 비중을 낮추고 채권과 금 비중을 높이며 11~4월에는 주식 비중을 늘린다", time: "09:21" },
    { name: "갭 상승 단타 전략", summary: "시가가 전날 종가보다 3% 이상 높게 시작하면 사서 당일 종가에 판다", time: "12:00", decoy: true },
  ],
};

const plain = (text: string) => text.normalize("NFKC").replace(/(\d),(?=\d{3})/g, "$1");
const numbersIn = (text: string) => new Set([...plain(text).matchAll(/\d+(?:\.\d+)?/g)].map(([n]) => Number(n)));

function missingRules(testCase: (typeof CASES)[number], reading: Reading): string[] {
  const entries = reading.strategies.flatMap((s) => [
    ...Object.entries(s.rules).map(([key, e]) => ({ label: RULE_FIELDS.find(([k]) => k === key)![1] as string, value: e!.value })),
    ...s.extras,
    ...s.formulas.map((e) => ({ label: "수식", value: e.value })),
    ...s.claims,
  ]);
  return testCase.answer
    .flatMap((strategy) => strategy.rules)
    .filter((rule) => !rule.note.includes("존버")) // 사장 결정: 존버 수치는 담지 않는다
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
}

const compact = (s: Reading["strategies"][number]) =>
  [
    ...Object.entries(s.rules).map(([key, e]) => `${RULE_FIELDS.find(([k]) => k === key)![1]}=${e!.value}`),
    ...s.extras.map((e) => `${e.label}=${e.value}`),
    ...s.claims.map((e) => `${e.label}=${e.value}`),
  ].join(" / ");

const [mode, target, ...rest] = process.argv.slice(2);

if (mode === "score") {
  const testCase = CASES.find((c) => c.id === target);
  if (!testCase) throw new Error(`없는 시험 영상: ${target}`);
  for (const file of rest) {
    const data = JSON.parse(readFileSync(file, "utf8"));
    const reading: Reading = data.strategies ? data : data.reading1;
    console.log(`${path.basename(file)}: 전략 ${reading.strategies.length}개, 빠진 규칙 ${missingRules(testCase, reading).length} → ${missingRules(testCase, reading).join(", ") || "-"}`);
  }
  process.exit(0);
}

if (mode !== "read" || !target) throw new Error("사용법: read <대상> [횟수] 또는 score <시험영상 id> <파일들>");
if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY가 없습니다. 저장소 루트에서 실행하세요.");
const list = MERGED[target];
if (!list) throw new Error(`합친 목록이 없는 대상: ${target}`);
const count = Number(rest[0] ?? "2");
const testCase = CASES.find((c) => c.id === target);
const out = path.join(root, `detail-${process.env.RUN_NAME ?? "run"}`);
mkdirSync(out, { recursive: true });
const name = testCase ? testCase.id : target.replace(/^yt:/, "");

const listText = list.map((item, i) => `${i + 1}. ${item.name} (영상 ${item.time}쯤): ${item.summary}`).join("\n");
const SECTION = `전략 나누기
- 읽을 전략은 아래 목록에 있는 것뿐이다. 목록의 전략마다 strategies에 하나씩 적고, name은 목록의 이름을 그대로 쓴다.
- 목록에 있어도 영상에서 찾을 수 없는 전략은 strategies에 적지 않는다. 영상에 없는 전략의 규칙을 지어내지 않는다.
- 목록에 없는 전략은 적지 않는다.
- 규칙은 그 전략에 대해 영상이 말한 것만 적는다. 다른 전략의 표 행이나 수치를 섞지 않는다. 앞 전략에서 그대로 이어지는 조건도 그 전략에 다시 적는다.

읽을 전략 목록
${listText}

항목`;

const real = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
/** 앱의 읽기와 똑같이 호출하되, 읽기 지시문의 전략 나누기 부분만 목록으로 바꾼다. */
const client = {
  models: real.models,
  interactions: {
    create: (body: { input: Array<{ type: string; text?: string }> }, options: unknown) =>
      (real.interactions.create as (b: unknown, o: unknown) => unknown)(
        {
          ...body,
          input: body.input.map((part) => {
            if (part.type !== "text" || !part.text?.includes("전략 나누기")) return part;
            const text = part.text.replace(/전략 나누기\n[\s\S]*?\n\n항목/, SECTION);
            if (text === part.text || !text.includes("읽을 전략 목록")) throw new Error("읽기 지시문을 목록으로 바꾸지 못했습니다. 앱의 지시문이 바뀌었는지 확인하세요.");
            return { ...part, text };
          }),
        },
        options,
      ),
  },
} as unknown as Parameters<typeof createGeminiReader>[0];
const gemini = createGeminiReader(client, { ...appSettings, firstReadModel: appSettings.fallbackModel });

let video: { uri: string; mimeType?: string };
if (testCase?.slides.length) {
  let file = await real.files.upload({ file: path.join(root, "media", `${testCase.id}.mp4`), config: { mimeType: "video/mp4" } });
  while (file.state === "PROCESSING") {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    file = await real.files.get({ name: file.name! });
  }
  video = { uri: file.uri!, mimeType: "video/mp4" };
} else {
  const id = testCase ? testCase.videoId : target.replace(/^yt:/, "");
  video = { uri: `https://www.youtube.com/watch?v=${id}` };
}

for (let n = 1; n <= count; n++) {
  const saved = path.join(out, `${name}_${n}.json`);
  let reading: Reading;
  if (existsSync(saved)) {
    reading = JSON.parse(readFileSync(saved, "utf8"));
  } else {
    for (let attempt = 1; ; attempt++) {
      try {
        reading = await gemini.read(video, 1, new AbortController().signal);
        break;
      } catch (error) {
        const kind = (error as { kind?: string }).kind;
        if (kind === "daily_quota") {
          console.log("하루 한도에 걸려 멈춥니다.");
          process.exit(0);
        }
        if (attempt >= 5) throw error;
        console.log(`읽기 ${n}: 오류(${kind ?? String(error).slice(0, 80)}), 2분 뒤 다시(${attempt}/5)`);
        await new Promise((resolve) => setTimeout(resolve, 120_000));
      }
    }
    writeFileSync(saved, JSON.stringify(reading, null, 2), "utf8");
    await new Promise((resolve) => setTimeout(resolve, 20_000));
  }
  const decoys = list.filter((item) => item.decoy).map((item) => item.name);
  const filledDecoys = reading.strategies.filter((s) => decoys.some((d) => s.name.includes(d) || d.includes(s.name)));
  const missing = testCase ? missingRules(testCase, reading) : [];
  console.log(
    `${name} 읽기 ${n}: 전략 ${reading.strategies.length}개, 미끼 채운 것 ${filledDecoys.length}/${decoys.length}` +
      (testCase ? `, 빠진 규칙 ${missing.length}${missing.length ? ` → ${missing.join(", ")}` : ""}` : ""),
  );
  for (const s of reading.strategies) console.log(`  - ${s.name}${decoys.some((d) => s.name.includes(d)) ? " [미끼]" : ""}: ${compact(s)}`);
}
