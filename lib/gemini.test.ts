// @vitest-environment node
import { GoogleGenAI } from "@google/genai";
import { afterEach, describe, expect, test, vi } from "vitest";

import { settings } from "@/app.config";
import { createGeminiReader, type GeminiClient } from "@/lib/gemini";

const video = { uri: "https://www.youtube.com/watch?v=FTeWElC_TN4" };
const signal = new AbortController().signal;
/** 분당 한도를 만났을 때 기다리는 시간을 시험에서는 짧게 한다. */
const quickWait = { ...settings, quotaWaitSeconds: 0.02 };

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
    ["없음", false],
    ["해당 없음", false],
    ["없음.", false],
    ["수수료 없음", true],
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
    const reader = createGeminiReader(failing(error), quickWait);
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

describe("기본 모델이 막히면 그 단계만 대체 모델로 넘어간다 (수용 기준 30·32)", () => {
  const primary = settings.firstReadModel;
  const fallback = settings.fallbackModel;
  const overloaded = { status: 503, message: "503 gemini-4-hydrogen is currently experiencing high demand" };
  const perDay = { status: 429, message: "429 quota", body: '{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}' };

  /** 호출마다 모델 이름을 보고 답하거나 오류를 던진다. */
  function byModel(behavior: Record<string, unknown>, answer: unknown = output) {
    const create = vi.fn(async (params: unknown) => {
      const model = (params as { model: string }).model;
      const result = behavior[model];
      if (result) throw result;
      return stream(events(answer));
    });
    return { client: { interactions: { create }, models: {} } as unknown as GeminiClient, create };
  }
  const modelsOf = (create: { mock: { calls: unknown[][] } }) => create.mock.calls.map(([params]) => (params as { model: string }).model);

  test.each([
    ["과부하(503)", overloaded],
    ["하루 한도(429)", perDay],
  ])("%s이면 같은 모델로 다시 보내지 않고 대체 모델로 읽는다", async (_name, error) => {
    const { client, create } = byModel({ [primary]: error });
    const used: string[] = [];
    const reading = await createGeminiReader(client, settings).read(video, 1, signal, (model) => used.push(model));
    expect(reading.strategies).toHaveLength(1);
    expect(modelsOf(create)).toEqual([primary, fallback]);
    expect(used).toEqual([primary, fallback]);
  });

  test("비교 단계도 같은 규칙을 따른다", async () => {
    const answer = { strategies: [{ first: 0, second: 0, rules: [], extras: [], formulas: [], claims: [] }] };
    const { client, create } = byModel({ [settings.compareModel]: overloaded }, answer);
    const used: string[] = [];
    const empty = { title: "", channel: "", strategies: [] };
    await createGeminiReader(client, settings).align(empty, empty, signal, (model) => used.push(model));
    expect(modelsOf(create)).toEqual([settings.compareModel, fallback]);
    expect(used).toEqual([settings.compareModel, fallback]);
  });

  test("한 단계가 넘어가도 다음 요청은 다시 기본 모델부터 시작한다", async () => {
    const calls: string[] = [];
    const create = vi.fn(async (params: unknown) => {
      const model = (params as { model: string }).model;
      calls.push(model);
      if (calls.length === 1) throw overloaded;
      return stream(events(output));
    });
    const reader = createGeminiReader({ interactions: { create }, models: {} } as unknown as GeminiClient, settings);
    await reader.read(video, 1, signal);
    await reader.read(video, 2, signal);
    expect(calls).toEqual([primary, fallback, primary]);
  });

  test("받는 도중에 온 과부하 알림도 대체 모델로 넘어간다", async () => {
    const calls: string[] = [];
    const create = vi.fn(async (params: unknown) => {
      calls.push((params as { model: string }).model);
      return calls.length === 1
        ? stream([{ event_type: "error", error: { code: "service_unavailable", message: "high demand" } }])
        : stream(events(output));
    });
    await createGeminiReader({ interactions: { create }, models: {} } as unknown as GeminiClient, settings).read(video, 1, signal);
    expect(calls).toEqual([primary, fallback]);
  });

  test("받는 도중의 시간 초과 알림은 넘어가지 않고 그대로 알린다", async () => {
    const create = vi.fn(async () => stream([{ event_type: "error", error: { code: "gateway_timeout", message: "Deadline expired" } }]));
    const reader = createGeminiReader({ interactions: { create }, models: {} } as unknown as GeminiClient, settings);
    await expect(reader.read(video, 1, signal)).rejects.toMatchObject({ kind: "temporary" });
    expect(create).toHaveBeenCalledTimes(1);
  });

  test("대체 모델도 거절하면 멈추고 그 이유를 알린다", async () => {
    const { client, create } = byModel({ [primary]: overloaded, [fallback]: perDay });
    await expect(createGeminiReader(client, settings).read(video, 1, signal)).rejects.toMatchObject({ kind: "daily_quota" });
    expect(modelsOf(create)).toEqual([primary, fallback]);
  });

  test.each([
    ["서버 내부 오류(500)", { status: 500, message: "internal" }],
    ["네트워크 끊김", new TypeError("fetch failed")],
    ["키 오류(401)", { status: 401, message: "bad key" }],
    ["볼 수 없는 영상(403)", { status: 403, message: "no permission" }],
  ])("%s은 넘어가지 않고 그대로 알린다", async (_name, error) => {
    const { client, create } = byModel({ [primary]: error });
    await expect(createGeminiReader(client, settings).read(video, 1, signal)).rejects.toBeInstanceOf(Error);
    expect(modelsOf(create)).toEqual([primary]);
  });

  test("대체 모델이 기본 모델과 같은 이름이면 넘어가지 않는다", async () => {
    const { client, create } = byModel({ [primary]: overloaded });
    const same = { ...settings, fallbackModel: primary };
    await expect(createGeminiReader(client, same).read(video, 1, signal)).rejects.toMatchObject({ kind: "temporary" });
    expect(modelsOf(create)).toEqual([primary]);
  });

  test("중지한 요청은 대체 모델로 다시 보내지 않는다", async () => {
    const controller = new AbortController();
    const create = vi.fn(async () => {
      controller.abort();
      throw overloaded;
    });
    const reader = createGeminiReader({ interactions: { create }, models: {} } as unknown as GeminiClient, settings);
    await expect(reader.read(video, 1, controller.signal)).rejects.toBeDefined();
    expect(create).toHaveBeenCalledTimes(1);
  });

  test("영상 길이를 재는 첫 요청도 같은 규칙으로 넘어간다", async () => {
    const asked: string[] = [];
    const countTokens = vi.fn(async (params: { model: string }) => {
      asked.push(params.model);
      if (params.model === primary) throw overloaded;
      return { totalTokens: 101149 };
    });
    const client = { interactions: {}, models: { countTokens } } as unknown as GeminiClient;
    expect(await createGeminiReader(client, settings).durationSeconds(video, signal)).toBe(973);
    expect(asked).toEqual([primary, fallback]);
  });

  test("영상이 없다는 알림에 들어 있는 'unavailable'은 과부하로 보지 않는다", async () => {
    const create = vi.fn(async () => stream([{ event_type: "error", error: { code: "failed", message: "The video is unavailable" } }]));
    const reader = createGeminiReader({ interactions: { create }, models: {} } as unknown as GeminiClient, settings);
    await expect(reader.read(video, 1, signal)).rejects.toBeInstanceOf(Error);
    expect(create).toHaveBeenCalledTimes(1);
  });

  describe("분당 한도에 걸리면 기다렸다 한 번만 다시 요청한다 (수용 기준 35)", () => {
    const perMinute = { status: 429, message: "429 limit: 250000 input tokens per minute on Free Tier" };
    const sequence = (...results: unknown[]) => {
      const models: string[] = [];
      const create = vi.fn(async (params: unknown) => {
        models.push((params as { model: string }).model);
        const next = results[models.length - 1];
        if (next instanceof Error || (typeof next === "object" && next !== null && "status" in next)) throw next;
        return stream(events(output));
      });
      return { client: { interactions: { create }, models: {} } as unknown as GeminiClient, models, create };
    };

    test("같은 모델로 한 번 더 요청하고, 기다리는 동안 알린다", async () => {
      const { client, models } = sequence(perMinute, "ok");
      const waiting: boolean[] = [];
      const reading = await createGeminiReader(client, quickWait).read(video, 1, signal, undefined, (on) => waiting.push(on));
      expect(reading.strategies).toHaveLength(1);
      expect(models).toEqual([primary, primary]);
      expect(waiting).toEqual([true, false]);
    });

    test("기다린 시간은 설정값을 따른다", async () => {
      vi.useFakeTimers();
      try {
        const { client, models } = sequence(perMinute, "ok");
        const pending = createGeminiReader(client, { ...settings, quotaWaitSeconds: 60 }).read(video, 1, signal);
        await vi.advanceTimersByTimeAsync(59_000);
        expect(models).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(2_000);
        await pending;
        expect(models).toHaveLength(2);
      } finally {
        vi.useRealTimers();
      }
    });

    test("다시 걸리면 더 기다리지 않고 멈춘다", async () => {
      const { client, models } = sequence(perMinute, perMinute, "ok");
      await expect(createGeminiReader(client, quickWait).read(video, 1, signal)).rejects.toMatchObject({ kind: "quota" });
      expect(models).toHaveLength(2);
    });

    test("기다리는 도중에 중지하면 바로 멈추고 다시 요청하지 않는다", async () => {
      const controller = new AbortController();
      const { client, models } = sequence(perMinute, "ok");
      const pending = createGeminiReader(client, { ...settings, quotaWaitSeconds: 60 }).read(video, 1, controller.signal);
      setTimeout(() => controller.abort(), 20);
      await expect(pending).rejects.toBeDefined();
      expect(models).toHaveLength(1);
    });

    test("기다린 뒤 과부하이면 대체 모델로 넘어간다", async () => {
      const { client, models } = sequence(perMinute, overloaded, "ok");
      await createGeminiReader(client, quickWait).read(video, 1, signal);
      expect(models).toEqual([primary, primary, fallback]);
    });

    test.each([
      ["분당이라는 말이 없는 한도 오류", { status: 429, message: "429 RESOURCE_EXHAUSTED" }],
      ["받는 도중에 온 한도 알림", null],
    ])("%s는 기다리지 않고 바로 멈춘다(하루 한도 요청을 낭비하지 않는다)", async (_name, error) => {
      const create = vi.fn(async () => {
        if (error) throw error;
        return stream([{ event_type: "error", error: { code: "resource_exhausted", message: "quota exhausted" } }]);
      });
      const waiting: boolean[] = [];
      const reader = createGeminiReader({ interactions: { create }, models: {} } as unknown as GeminiClient, quickWait);
      await expect(reader.read(video, 1, signal, undefined, (on) => waiting.push(on))).rejects.toMatchObject({ kind: "quota" });
      expect(create).toHaveBeenCalledTimes(1);
      expect(waiting).toEqual([]);
    });

    test("하루 한도는 기다리지 않고 바로 대체 모델로 간다", async () => {
      const { client, models } = sequence(perDay, "ok");
      const waiting: boolean[] = [];
      await createGeminiReader(client, quickWait).read(video, 1, signal, undefined, (on) => waiting.push(on));
      expect(models).toEqual([primary, fallback]);
      expect(waiting).toEqual([]);
    });
  });

  test("SDK가 알아서 다시 보내지 않게 한다. 실패한 요청도 하루 한도에 들어간다", async () => {
    const { client, create } = fakeClient(output);
    await createGeminiReader(client, settings).read(video, 1, signal);
    expect(create.mock.calls[0][1]).toMatchObject({ maxRetries: 0 });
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

describe("주기 칸에 들어온 날짜 범위는 백테스트 기간으로 옮긴다 (수용 기준 37)", () => {
  const entry = (value: string, extra = {}) => ({ value, time: "09:20", source: "screen_table", quote: "2020~26년", ...extra });
  const readStrategy = async (rules: Record<string, unknown>) => {
    const answer = { title: "t", strategies: [{ name: "s", rules }] };
    return (await createGeminiReader(fakeClient(answer).client, settings).read(video, 1, signal)).strategies[0];
  };
  const read = async (rules: Record<string, unknown>) => (await readStrategy(rules)).rules;

  test("연도가 든 날짜 범위만 있으면 백테스트 기간으로 옮기고, 시점·출처·인용은 그대로 둔다", async () => {
    const rules = await read({ period: entry("2020년~2026년") });
    expect(rules).not.toHaveProperty("period");
    expect(rules.backtest_period).toEqual({ value: "2020년~2026년", time: "09:20", source: "screen_table", quote: "2020~26년" });
  });

  test.each([
    ["2025년 10월부터 2026년 7월까지"],
    ["2020~26년"],
    ["2020년 3월 1일~2026년 7월 31일"],
    ["2018-2026"],
  ])("연도와 월·일이 든 구간도 옮긴다: %s", async (value) => {
    const rules = await read({ period: entry(value) });
    expect(rules).not.toHaveProperty("period");
    expect(rules.backtest_period?.value).toBe(value);
  });

  test("백테스트 기간에 같은 범위가 이미 있으면 주기 칸의 값만 버린다", async () => {
    const strategy = await readStrategy({
      period: entry("2020년~2026년"),
      backtest_period: entry("2020~2026년", { time: "12:18" }),
    });
    expect(strategy.rules).not.toHaveProperty("period");
    expect(strategy.rules.backtest_period).toMatchObject({ value: "2020~2026년", time: "12:18" });
    expect(strategy.extras).toEqual([]);
  });

  test("백테스트 기간에 다른 범위가 이미 있으면 주기 칸의 값을 기타 조건으로 남겨 두 읽기가 다를 때 카드가 되게 한다", async () => {
    const strategy = await readStrategy({
      period: entry("2020년~2026년"),
      backtest_period: entry("2018년~2026년", { time: "12:18" }),
    });
    expect(strategy.rules).not.toHaveProperty("period");
    expect(strategy.rules.backtest_period).toMatchObject({ value: "2018년~2026년", time: "12:18" });
    expect(strategy.extras).toEqual([
      { label: "주기 칸에 적힌 날짜 범위", value: "2020년~2026년", time: "09:20", source: "screen_table", quote: "2020~26년" },
    ]);
  });

  test.each([
    ["7일"],
    ["3개월마다 교체"],
    ["매월 첫 거래일"],
    ["2020년부터 매월 리밸런싱"],
    ["2020년 1월 1일부터 7일마다"],
    ["분기마다"],
    ["1월 1일"],
    ["2020년부터 분기별 리밸런싱"],
    ["2026년 월말 교체"],
    ["2020년 1월 3개월 보유"],
    ["2020년 3월 2주 보유"],
    ["상위 2020개 종목 보유"],
    ["2000일"],
    ["2020년 7일"],
    ["2020년"],
    ["2020년 이후"],
    ["2020년부터 현재까지"],
  ])("날짜 범위가 아니면 주기 칸에 그대로 둔다: %s", async (value) => {
    const rules = await read({ period: entry(value, { source: "speech" }) });
    expect(rules.period?.value).toBe(value);
    expect(rules).not.toHaveProperty("backtest_period");
  });

  test("날짜 범위를 옮겨도 다른 항목은 건드리지 않는다", async () => {
    const rules = await read({
      period: entry("2020년~2026년"),
      weighting: entry("동일 비중", { source: "speech" }),
    });
    expect(rules.weighting?.value).toBe("동일 비중");
  });
});
