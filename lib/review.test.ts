// @vitest-environment node
import { describe, expect, test } from "vitest";

import { aligned, entry, pairing, reading, strategy } from "@/lib/fixtures";
import { buildDraft, resolveDraft } from "@/lib/review";
import type { Alignment, Reading } from "@/lib/types";

const one = (first: string, second: string, verdict?: boolean) =>
  buildDraft(
    reading(strategy({ rules: { ranking: entry(first) } })),
    reading(strategy({ rules: { ranking: entry(second, "10:33") } })),
    aligned(pairing({ rules: verdict === undefined ? {} : { ranking: verdict } })),
  );

describe("확인 필요 고르기 (수용 기준 8)", () => {
  test("두 번 같은 값은 카드가 되지 않는다", () => {
    const draft = one("최근 14일 수익률", "최근 14일 수익률");
    expect(draft.items).toEqual([]);
    expect(draft.agreedCount).toBe(1);
    expect(draft.strategies[0].rules[2]).toMatchObject({ kind: "agreed", label: "매수·순위 기준" });
  });

  test.each([
    ["최근 14일 수익률", "최근 40일 수익률"],
    ["3일마다 교체", "3주마다 교체"],
    ["120일선 위에서 보유", "120일선 아래에서 보유"],
    ["PER 10 이하", "PER 10 이상"],
    ["비용 0.5%", "비용 0.05%"],
    ["상위 20개", "상위 2.0개"],
    ["거래대금 1000억 이상", "거래대금 1000만 이상"],
    ["5일선 상회", "5일선 하회"],
    ["RSI ≤ 30", "RSI ≥ 30"],
    ["-5% 이하", "5% 이하"],
    ["주식 60%, 채권 40%", "주식 40%, 채권 60%"],
    ["5일선이 20일선 위", "20일선이 5일선 위"],
    ["PBR 높은 순", "PBR 낮은 순"],
  ])("숫자·단위·방향이 다르면 같다는 판정이 있어도 카드가 된다: %s / %s", (first, second) => {
    const draft = one(first, second, true);
    expect(draft.items).toHaveLength(1);
    expect(draft.items[0]).toMatchObject({ reason: "mismatch", first, second, time: "10:31", label: "매수·순위 기준" });
  });

  test("표현만 다르고 같은 뜻이면 카드가 되지 않는다", () => {
    expect(one("14일 수익률 순", "최근 14일 동안의 수익률 순위", true).items).toEqual([]);
  });

  test("숫자 천 단위 쉼표는 같은 값이다", () => {
    expect(one("거래대금 1,000억", "거래대금 1000억", true).items).toEqual([]);
  });

  test("표현이 다른데 같다는 판정이 없으면 카드가 된다", () => {
    expect(one("코스피 종목", "코스닥 종목").items).toHaveLength(1);
  });

  test("한쪽 읽기에만 있는 조건은 카드가 된다", () => {
    const draft = buildDraft(
      reading(strategy({ rules: { cost: entry("0.2%") } })),
      reading(strategy()),
      aligned(pairing()),
    );
    expect(draft.items).toMatchObject([{ first: "0.2%", second: null, label: "거래 비용" }]);
  });

  test("두 번 다 없는 조건은 영상에 없음이고 카드가 아니다", () => {
    const draft = buildDraft(reading(strategy()), reading(strategy()), aligned(pairing()));
    expect(draft.items).toEqual([]);
    expect(draft.strategies[0].rules).toHaveLength(9);
    expect(draft.strategies[0].rules.every((slot) => slot.kind === "none")).toBe(true);
  });

  test("영상이 모호하면 두 값이 같아도 해석을 담은 카드가 된다", () => {
    const vague = entry("MDD 73%", "11:02", {
      quote: "한 줄\n두 줄\n세 줄\n네 줄",
      ambiguity: { why: "필터를 켠 값인지 불분명", interpretations: ["필터를 끈 값", "필터를 켠 값"] },
    });
    const draft = buildDraft(
      reading(strategy({ claims: [{ ...vague, label: "MDD" }] })),
      reading(strategy({ claims: [{ ...entry("MDD 73%", "11:02"), label: "MDD" }] })),
      aligned(pairing({ claims: [{ first: 0, second: 0, same: true }] })),
    );
    expect(draft.items).toMatchObject([
      { reason: "ambiguous", why: "필터를 켠 값인지 불분명", interpretations: ["필터를 끈 값", "필터를 켠 값"] },
    ]);
    expect(draft.items[0].quote?.split("\n")).toHaveLength(3);
  });

  describe("같은 화면의 같은 값이 다른 전략에서 모호할 때", () => {
    const claim = (value: string, time: string, extra: Partial<Parameters<typeof entry>[2]> = {}) => ({
      ...entry(value, time, extra),
      label: "최대낙폭(MDD)",
    });
    const vague = {
      ambiguity: { why: "73%가 기존 전략의 값인지 신규 전략의 값인지 불분명", interpretations: [] as string[] },
    };
    const two = (older: ReturnType<typeof claim>, newer: ReturnType<typeof claim>) =>
      buildDraft(
        reading(strategy({ name: "기존", claims: [older] }), strategy({ name: "신규", claims: [newer] })),
        reading(strategy({ name: "기존", claims: [older] }), strategy({ name: "신규", claims: [newer] })),
        aligned(
          pairing({ first: 0, second: 0, claims: [{ first: 0, second: 0, same: true }] }),
          pairing({ first: 1, second: 1, claims: [{ first: 0, second: 0, same: true }] }),
        ),
      );

    test("모호하다고 표시되지 않은 쪽 값도 확인 카드가 된다", () => {
      const draft = two(claim("73%", "12:15"), claim("73%", "12:15", vague));
      expect(draft.items).toHaveLength(2);
      expect(draft.items.map((item) => item.strategyName)).toEqual(
        expect.arrayContaining([expect.stringContaining("기존"), expect.stringContaining("신규")]),
      );
      const older = draft.items.find((item) => item.strategyName.includes("기존"))!;
      expect(older).toMatchObject({ reason: "ambiguous", first: "73%", second: "73%" });
      expect(older.why).toContain("신규");
      expect(older.why).toContain(vague.ambiguity.why);
    });

    test("두 읽기가 같은 값을 다른 이름으로 적어도, 모호함이 2차 읽기에만 있어도 확인 카드가 된다", () => {
      const older = { ...entry("73%", "12:15"), label: "최대낙폭(MDD)" };
      const newerFirst = { ...entry("73%", "12:15"), label: "최대낙폭(MDD)" };
      const newerSecond = { ...entry("73%", "12:16", vague), label: "MDD" };
      const draft = buildDraft(
        reading(strategy({ name: "기존", claims: [older] }), strategy({ name: "신규", claims: [newerFirst] })),
        reading(
          strategy({ name: "기존", claims: [{ ...older, label: "MDD", time: "12:16" }] }),
          strategy({ name: "신규", claims: [newerSecond] }),
        ),
        aligned(
          pairing({ first: 0, second: 0, claims: [{ first: 0, second: 0, same: true }] }),
          pairing({ first: 1, second: 1, claims: [{ first: 0, second: 0, same: true }] }),
        ),
      );
      const names = draft.items.map((item) => item.strategyName);
      expect(names).toHaveLength(2);
      expect(names.some((name) => name.includes("기존"))).toBe(true);
    });

    test("카드 안내에는 다른 전략을 번호가 붙은 제목으로 부른다", () => {
      const draft = two(claim("73%", "12:15"), claim("73%", "12:15", vague));
      const older = draft.items.find((item) => item.strategyName.includes("기존"))!;
      expect(older.why).toContain("전략 2 신규");
    });

    test("시점이 다르면 그대로 일치로 둔다", () => {
      const draft = two(claim("73%", "05:00"), claim("73%", "12:15", vague));
      expect(draft.items).toHaveLength(1);
      expect(draft.items[0].strategyName).toContain("신규");
    });

    test("값이 다르면 그대로 일치로 둔다", () => {
      const draft = two(claim("41%", "12:15"), claim("73%", "12:15", vague));
      expect(draft.items).toHaveLength(1);
    });

    test("숫자가 없는 값은 같은 시점이어도 번지지 않는다", () => {
      const draft = two(claim("코스피", "12:15"), claim("코스피", "12:15", vague));
      expect(draft.items).toHaveLength(1);
    });

    test("같은 전략 안에서는 번지지 않는다", () => {
      const first = { ...claim("73%", "12:15"), label: "최대낙폭(MDD)" };
      const second = { ...claim("73%", "12:15", vague), label: "최대낙폭(MDD)" };
      const same = strategy({ claims: [first, second] });
      const draft = buildDraft(
        reading(same),
        reading(same),
        aligned(
          pairing({
            claims: [
              { first: 0, second: 0, same: true },
              { first: 1, second: 1, same: true },
            ],
          }),
        ),
      );
      expect(draft.items).toHaveLength(1);
    });
  });

  test("한 번 읽기에서만 찾은 전략은 그 조건마다 카드가 된다", () => {
    const draft = buildDraft(
      reading(strategy({ rules: { ranking: entry("14일"), holdings: entry("3개") } })),
      reading(),
      aligned(pairing({ second: null })),
    );
    expect(draft.items).toHaveLength(2);
  });

  test("짝짓기 결과가 빠뜨리거나 겹쳐도 읽은 값은 하나도 사라지지 않는다", () => {
    const first: Reading = reading(
      strategy({ formulas: [entry("A = 1"), entry("B = 2")], rules: { ranking: entry("14일") } }),
      strategy({ name: "두 번째", rules: { exit: entry("120일선 이탈") } }),
    );
    const second: Reading = reading(strategy({ formulas: [entry("A = 1")] }));
    const broken: Alignment = aligned(
      pairing({ first: 0, second: 0, formulas: [{ first: 0, second: 0, same: true }, { first: 0, second: 0, same: true }, { first: 9, second: null, same: true }] }),
      pairing({ first: 0, second: 5 }),
    );
    const draft = buildDraft(first, second, broken);
    const values = draft.items.map((item) => item.first);
    expect(values).toEqual(expect.arrayContaining(["B = 2", "14일", "120일선 이탈"]));
    expect(draft.strategies).toHaveLength(2);
    expect(draft.agreedCount).toBe(1);
  });
});

describe("고르기 (수용 기준 11·12·13)", () => {
  const draft = buildDraft(
    reading(strategy({ rules: { ranking: entry("14일"), cost: entry("0.2%", "12:00") }, claims: [{ ...entry("73%", "11:02", { ambiguity: { why: "필터 조건 불분명", interpretations: ["끈 값", "켠 값"] } }), label: "MDD" }] })),
    reading(strategy({ rules: { ranking: entry("40일") }, claims: [{ ...entry("73%", "11:02"), label: "MDD" }] })),
    aligned(pairing({ claims: [{ first: 0, second: 0, same: true }] })),
  );
  const [ranking, cost, mdd] = draft.items;

  test("모든 카드를 고르지 않으면 문서를 만들 수 없다", () => {
    expect(() => resolveDraft(draft, { [ranking.id]: { choice: "first" } })).toThrow(/2곳/);
  });

  test("직접 고치기는 값을 적어야 고른 것이 된다", () => {
    expect(() =>
      resolveDraft(draft, { [ranking.id]: { choice: "custom", value: "  " }, [cost.id]: { choice: "first" }, [mdd.id]: { choice: "ambiguous" } }),
    ).toThrow(/1곳/);
  });

  test("모호한 카드에는 1차·2차 값을, 다른 카드에는 해석을 고를 수 없다", () => {
    const rest = { [cost.id]: { choice: "first" } } as const;
    expect(() => resolveDraft(draft, { ...rest, [ranking.id]: { choice: "first" }, [mdd.id]: { choice: "first" } })).toThrow(/1곳/);
    expect(() => resolveDraft(draft, { ...rest, [ranking.id]: { choice: "interpretation", index: 0 }, [mdd.id]: { choice: "ambiguous" } })).toThrow(/1곳/);
  });

  test("고른 값에는 사장 확인, 남긴 값에는 모호가 붙고 수가 맞는다", () => {
    const resolved = resolveDraft(draft, {
      [ranking.id]: { choice: "custom", value: "21일" },
      [cost.id]: { choice: "second" },
      [mdd.id]: { choice: "ambiguous" },
    });
    const rules = resolved.strategies[0].rules;
    expect(rules[2]).toMatchObject({ value: "21일", time: "10:31", mark: "confirmed" });
    expect(rules[7]).toMatchObject({ value: "영상에 없음", mark: "confirmed" });
    expect(resolved.strategies[0].claims[0]).toMatchObject({ value: "73%", mark: "ambiguous", note: "필터 조건 불분명", time: "11:02" });
    expect(resolved.counts).toEqual({ ownerChecked: 2, ambiguous: 1, notInVideo: 8 });
    expect(resolved.records).toHaveLength(3);
    expect(resolved.records[0]).toMatchObject({ time: "10:31", reads: "1차 14일 · 2차 40일", choice: "사장 확인 21일" });
  });

  test("해석을 고르면 그 해석이 사장 확인으로 붙는다", () => {
    const resolved = resolveDraft(draft, {
      [ranking.id]: { choice: "first" },
      [cost.id]: { choice: "first" },
      [mdd.id]: { choice: "interpretation", index: 1 },
    });
    expect(resolved.strategies[0].claims[0]).toMatchObject({ value: "73% (켠 값)", mark: "confirmed" });
  });

  const vague = (value: string, time: string) =>
    entry(value, time, { ambiguity: { why: "기간이 흐림", interpretations: ["10거래일"] } });
  const split = buildDraft(
    reading(strategy({ rules: { ranking: vague("14일", "05:00") } })),
    reading(strategy({ rules: { ranking: entry("40일", "12:30") } })),
    aligned(pairing()),
  );
  const mismatch = buildDraft(
    reading(strategy({ rules: { ranking: entry("14일", "05:00") } })),
    reading(strategy({ rules: { ranking: entry("40일", "12:30") } })),
    aligned(pairing()),
  );

  test("두 값이 다른 모호 카드에서 해석을 고르면 고른 값이 앞에 오고 읽은 값은 참고로만 남는다", () => {
    const resolved = resolveDraft(split, { i1: { choice: "interpretation", index: 0 } });
    expect(resolved.strategies[0].rules[2].value).toBe("10거래일 (읽은 값: 14일 또는 40일)");
  });

  test("2차 값을 고르면 2차 읽기의 영상 시점이 붙는다", () => {
    expect(mismatch.items[0]).toMatchObject({ time: "05:00", secondTime: "12:30" });
    const resolved = resolveDraft(mismatch, { i1: { choice: "second" } });
    expect(resolved.strategies[0].rules[2]).toMatchObject({ value: "40일", time: "12:30" });
  });

  test("확인 기록에는 두 읽기가 실제로 적은 값이 남는다 (수용 기준 19)", () => {
    const draft = buildDraft(
      reading(strategy({ rules: { period: entry("3개월마다", "10:31", { ambiguity: { why: "w", interpretations: ["x"] } }) } })),
      reading(strategy({ rules: { period: entry("분기마다 (3개월)") } })),
      aligned(pairing({ rules: { period: true } })),
    );
    const resolved = resolveDraft(draft, { i1: { choice: "ambiguous" } });
    expect(resolved.records[0].reads).toContain("1차 3개월마다 · 2차 분기마다 (3개월)");
  });

  test("확인할 곳이 없으면 고르기 없이 문서를 만든다", () => {
    const clean = buildDraft(reading(strategy({ rules: { ranking: entry("14일") } })), reading(strategy({ rules: { ranking: entry("14일") } })), aligned(pairing()));
    expect(resolveDraft(clean, {}).counts).toEqual({ ownerChecked: 0, ambiguous: 0, notInVideo: 8 });
  });
});
