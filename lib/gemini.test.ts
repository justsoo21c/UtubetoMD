// @vitest-environment node
import { GoogleGenAI } from "@google/genai";
import { afterEach, describe, expect, test, vi } from "vitest";

import { settings } from "@/app.config";
import { createGeminiReader, type GeminiClient } from "@/lib/gemini";

const video = { uri: "https://www.youtube.com/watch?v=FTeWElC_TN4" };
const signal = new AbortController().signal;

const output = {
  title: "코인 돈 버는 법",
  channel: "",
  strategies: [
    {
      name: "듀얼 모멘텀",
      rules: {
        ranking: { value: "최근 14일 수익률", time: "00:10:31", source: "speech", quote: "14일 수익률로" },
        cost: { value: "영상에 없음", time: "", source: "speech" },
      },
      claims: [{ label: "MDD", value: "73%", time: "11:02", source: "screen_table", ambiguity: { why: "조건 불분명", interpretations: ["끈 값", "켠 값"] } }],
    },
  ],
};

/** 서버가 나눠 보내는 모양: 글 조각 두 개와 마지막 완료 알림 */
function events(answer: unknown, status = "completed") {
  const full = typeof answer === "string" ? answer : JSON.stringify(answer);
  const half = Math.ceil(full.length / 2);
  return [
    { event_type: "step.delta", index: 0, delta: { type: "thought_summary", content: { type: "text", text: "생각" } } },
    { event_type: "step.delta", index: 1, delta: { type: "text", text: full.slice(0, half) } },
    { event_type: "step.delta", index: 1, delta: { type: "text", text: full.slice(half) } },
    { event_type: "interaction.completed", interaction: { status } },
  ];
}
async function* stream(items: unknown[]) {
  yield* items;
}

function fakeClient(answer: unknown, status = "completed") {
  const create = vi.fn<(params: unknown, options?: unknown) => Promise<unknown>>(async () => stream(events(answer, status)));
  const countTokens = vi.fn(async () => ({ totalTokens: 101149 }));
  const client = { interactions: { create }, models: { countTokens } } as unknown as GeminiClient;
  return { client, create, countTokens };
}

const failing = (error: unknown) =>
  ({
    interactions: { create: async () => Promise.reject(error) },
    models: { countTokens: async () => Promise.reject(error) },
  }) as unknown as GeminiClient;

describe("Gemini 읽기", () => {
  test("토큰 수로 영상 길이를 가늠한다", async () => {
    const { client } = fakeClient(output);
    expect(await createGeminiReader(client, settings).durationSeconds(video, signal)).toBe(973);
  });

  test("두 번 읽기는 서로의 결과를 받지 않는 독립된 요청이다 (수용 기준 5)", async () => {
    const { client, create } = fakeClient(output);
    const reader = createGeminiReader(client, settings);
    await reader.read(video, 1, signal);
    await reader.read(video, 2, signal);
    const [first, second] = create.mock.calls.map(([params]) => params as Record<string, unknown>);
    expect(second.input).toEqual(first.input);
    expect(JSON.stringify(second)).not.toContain("듀얼 모멘텀");
    for (const params of [first, second]) {
      expect(params).not.toHaveProperty("previous_interaction_id");
      expect(params).toMatchObject({ store: false, model: "gemini-4-hydrogen" });
      expect(params.input).toMatchObject([
        { type: "video", uri: video.uri, resolution: "high", processing: "static" },
        { type: "text" },
      ]);
    }
  });

  test("읽기 결과의 시점을 맞추고, 영상에 없음과 빠진 목록을 정리한다", async () => {
    const { client } = fakeClient(output);
    const reading = await createGeminiReader(client, settings).read(video, 1, signal);
    const [strategy] = reading.strategies;
    expect(strategy.rules.ranking).toMatchObject({ value: "최근 14일 수익률", time: "10:31" });
    expect(strategy.rules).not.toHaveProperty("cost");
    expect(strategy.formulas).toEqual([]);
    expect(strategy.claims[0].ambiguity?.interpretations).toEqual(["끈 값", "켠 값"]);
  });

  test.each([
    ["언급 없음(비중 미명시)", false],
    ["미명시", false],
    ["명시되지 않음", false],
    ["별도의 교체 주기나 매도 조건은 없음", true],
    ["명시되지 않은 종목은 제외", true],
  ])("영상에 없다고 적은 값은 값으로 치지 않는다: %s", async (value, kept) => {
    const answer = { title: "t", strategies: [{ name: "s", rules: { weighting: { value, time: "01:00", source: "speech" } } }] };
    const reading = await createGeminiReader(fakeClient(answer).client, settings).read(video, 1, signal);
    expect("weighting" in reading.strategies[0].rules).toBe(kept);
  });

  test("이유가 비어 있어도 해석이 있으면 모호로 본다", async () => {
    const rules = { period: { value: "3개월", time: "01:00", source: "speech", ambiguity: { why: "", interpretations: ["3개월", "6개월"] } } };
    const { client } = fakeClient({ title: "t", strategies: [{ name: "s", rules }] });
    const reading = await createGeminiReader(client, settings).read(video, 1, signal);
    expect(reading.strategies[0].rules.period?.ambiguity?.interpretations).toEqual(["3개월", "6개월"]);
  });

  test("하루 한도는 오류 본문에만 적혀 있어도 알아본다", async () => {
    const error = { status: 429, message: "429 You exceeded your current quota.", body: '{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}' };
    await expect(createGeminiReader(failing(error), settings).read(video, 1, signal)).rejects.toMatchObject({ kind: "daily_quota" });
  });

  test("응답이 없으면 설정한 시간 뒤에 포기한다", async () => {
    const create = (_params: unknown, options: { signal: AbortSignal }) =>
      new Promise((_, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason)));
    const client = { interactions: { create }, models: {} } as unknown as GeminiClient;
    const reader = createGeminiReader(client, { ...settings, readTimeoutMinutes: 0.001 });
    await expect(reader.read(video, 1, signal)).rejects.toMatchObject({ kind: "temporary" });
  }, 2000);

  test.each([
    ["끊긴 응답", output, "incomplete"],
    ["JSON이 아닌 응답", "죄송합니다", "completed"],
    ["모양이 다른 응답", { strategies: "없음" }, "completed"],
  ])("%s은 결과로 쓰지 않는다", async (_name, answer, status) => {
    const { client } = fakeClient(answer, status);
    await expect(createGeminiReader(client, settings).read(video, 1, signal)).rejects.toMatchObject({ kind: "invalid" });
  });

  test.each([
    [{ status: 403, message: "The caller does not have permission" }, "unavailable"],
    [{ status: 429, message: "quota GenerateRequestsPerDayPerProjectPerModel-FreeTier" }, "daily_quota"],
    [{ status: 429, message: "quota PerMinute" }, "quota"],
    [{ status: 503, message: "overloaded" }, "temporary"],
    [{ status: 401, message: "bad key" }, "config"],
    [{ status: 400, message: "API key not valid" }, "config"],
    [new TypeError("fetch failed"), "temporary"],
  ])("오류를 사람이 알 수 있는 갈래로 나눈다: %o → %s (수용 기준 2·7)", async (error, kind) => {
    const reader = createGeminiReader(failing(error), settings);
    await expect(reader.durationSeconds(video, signal)).rejects.toMatchObject({ kind });
    await expect(reader.read(video, 1, signal)).rejects.toMatchObject({ kind });
  });

  test("나눠 받기로 요청한다. 한 번에 받는 요청은 서버가 10분에서 끊는다", async () => {
    const { client, create } = fakeClient(output);
    await createGeminiReader(client, settings).read(video, 1, signal);
    expect(create.mock.calls[0][0]).toMatchObject({ stream: true });
  });

  test.each([
    [{ code: "gateway_timeout", message: "Deadline expired before operation could complete." }, "temporary"],
    [{ code: "resource_exhausted", message: "quota PerDay" }, "daily_quota"],
  ])("받는 도중의 오류 알림은 결과로 쓰지 않는다: %o → %s", async (error, kind) => {
    const create = async () => stream([...events(output).slice(0, 2), { event_type: "error", error }]);
    const client = { interactions: { create }, models: {} } as unknown as GeminiClient;
    await expect(createGeminiReader(client, settings).read(video, 1, signal)).rejects.toMatchObject({ kind });
  });

  test("완료 알림 없이 끊긴 응답은 쓰지 않는다", async () => {
    const create = async () => stream(events(output).slice(0, 3));
    const client = { interactions: { create }, models: {} } as unknown as GeminiClient;
    await expect(createGeminiReader(client, settings).read(video, 1, signal)).rejects.toMatchObject({ kind: "invalid" });
  });

  test("짝짓기 결과의 -1은 상대가 없다는 뜻이다", async () => {
    const { client } = fakeClient({
      strategies: [
        { first: 0, second: -1, rules: [{ key: "ranking", same: true }], extras: [], formulas: [{ first: -1, second: 0, same: false }], claims: [] },
      ],
    });
    const empty = { title: "", channel: "", strategies: [] };
    const alignment = await createGeminiReader(client, settings).align(empty, empty, signal);
    expect(alignment.strategies[0]).toMatchObject({ first: 0, second: null, rules: { ranking: true } });
    expect(alignment.strategies[0].formulas).toEqual([{ first: null, second: 0, same: false }]);
  });
});

describe("서버 쪽 외부 통신 (수용 기준 26)", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("실제 SDK로 길이 확인과 읽기를 해도 Gemini API에만 요청한다", async () => {
    const hosts: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      hosts.push(url.hostname);
      if (url.pathname.endsWith(":countTokens")) {
        return new Response(JSON.stringify({ totalTokens: 1040 }), { headers: { "content-type": "application/json" } });
      }
      const body = events(output).map((event) => `event: ${event.event_type}\ndata: ${JSON.stringify(event)}\n\n`).join("");
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    });
    const reader = createGeminiReader(new GoogleGenAI({ apiKey: "test-key" }), settings);
    expect(await reader.durationSeconds(video, signal)).toBe(10);
    expect((await reader.read(video, 1, signal)).strategies).toHaveLength(1);
    expect(new Set(hosts)).toEqual(new Set(["generativelanguage.googleapis.com"]));
  });
});
