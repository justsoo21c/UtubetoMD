// @vitest-environment node
import { describe, expect, test } from "vitest";

import { fallbackWarning, normalizeTime, parseDocumentHeader, renderDocument, requestText } from "@/lib/document";
import { RULE_FIELDS, type DocEntry, type Resolved } from "@/lib/types";

const item = (over: Partial<DocEntry>): DocEntry => ({ label: "", value: "", time: "10:31", mark: null, ...over });

const rules = RULE_FIELDS.map(([key, label]) =>
  key === "ranking"
    ? item({ label, value: "최근 14일 | 수익률\n순위", mark: "confirmed" })
    : item({ label, value: "영상에 없음", time: "" }),
);

const resolved: Resolved = {
  title: '코인 "돈 버는 법" 3가지',
  channel: "알고 투자",
  strategies: [
    {
      name: "알트코인 듀얼 모멘텀",
      rules,
      extras: [],
      formulas: [item({ value: "r = P(t) / P(t-14) - 1" })],
      claims: [item({ label: "MDD", value: "73%", time: "11:02", mark: "ambiguous", note: "필터를 켠 값인지 불분명" })],
    },
  ],
  records: [{ time: "10:31", where: "전략 1 · 매수·순위 기준", reads: "1차 14일 · 2차 40일", choice: "사장 확인 14일" }],
  counts: { ownerChecked: 1, ambiguous: 1, notInVideo: 8 },
};
const meta = { videoId: "FTeWElC_TN4", converted: "2026-12-15", durationSeconds: 972 };

describe("전략 문서 (수용 기준 14·16–20)", () => {
  const md = renderDocument(resolved, meta);

  test("머리에 원본 링크, 영상 ID, 채널, 길이, 변환일, 읽기 방식, 세 가지 수를 적는다", () => {
    for (const line of [
      'title: "코인 \\"돈 버는 법\\" 3가지"',
      "source_url: https://youtu.be/FTeWElC_TN4",
      "video_id: FTeWElC_TN4",
      'channel: "알고 투자"',
      'duration: "약 16분"',
      "converted: 2026-12-15",
      "method: 두 번 읽기 비교",
      "owner_checked: 1",
      "ambiguous: 1",
      "not_in_video: 8",
    ]) {
      expect(md.split("\n")).toContain(line);
    }
  });

  test("채널과 길이를 모르면 적지 않는다", () => {
    const bare = renderDocument({ ...resolved, channel: "" }, { videoId: "FTeWElC_TN4", converted: "2026-12-15" });
    expect(bare).not.toMatch(/^channel:/m);
    expect(bare).not.toMatch(/^duration:/m);
    expect(bare).toMatch(/^video_id: FTeWElC_TN4$/m);
  });

  test("규칙 표에 고정 항목 아홉 개를 빠짐없이 둔다", () => {
    for (const [, label] of RULE_FIELDS) {
      expect(md).toMatch(new RegExp(`^\\| ${label} \\|`, "m"));
    }
    expect(md).toContain("| 거래 비용 | 영상에 없음 | |");
  });

  test("값에 영상 시점, 사장 확인, 모호 표시를 붙인다", () => {
    expect(md).toContain("| 매수·순위 기준 | 최근 14일 \\| 수익률 순위 (사장 확인) | [10:31] |");
    expect(md).toContain("r = P(t) / P(t-14) - 1    [10:31]");
    expect(md).toContain("- MDD: 73% [11:02] — ⚠ 모호: 필터를 켠 값인지 불분명");
  });

  test("성과는 출연자 주장이며 검증하지 않음으로 적는다", () => {
    expect(md).toContain("### 출연자 주장 성과\n\n출연자 주장이며 검증하지 않음.");
  });

  test("끝에 확인 기록을 둔다", () => {
    expect(md.trimEnd().split("## 확인 기록\n\n")[1]).toBe(
      "- [10:31] 전략 1 · 매수·순위 기준: 1차 14일 · 2차 40일 → 사장 확인 14일",
    );
  });
});

describe("영상 시점 검사 (수용 기준 15)", () => {
  const withRanking = (time: string): Resolved => ({
    ...resolved,
    strategies: [{ ...resolved.strategies[0], rules: rules.map((r) => (r.value === "영상에 없음" ? r : { ...r, time })) }],
  });

  test.each(["", "10:75", "abc", "99:00"])("시점이 잘못된 값이 있으면 문서를 만들지 않는다: '%s'", (time) => {
    expect(() => renderDocument(withRanking(time), meta)).toThrow(/영상 시점/);
  });

  test("길이를 조금 짧게 가늠해도 끝부분 시점은 받는다", () => {
    expect(() => renderDocument(withRanking("29:55"), { ...meta, durationSeconds: 1748 })).not.toThrow();
  });

  test("수식과 주장 성과의 시점도 검사한다", () => {
    const broken = { ...resolved, strategies: [{ ...resolved.strategies[0], claims: [item({ label: "MDD", value: "73%", time: "" })] }] };
    expect(() => renderDocument(broken, meta)).toThrow(/영상 시점/);
  });

  test.each([
    ["10:31", "10:31"],
    ["[09:05]", "09:05"],
    ["00:10:31", "10:31"],
    ["1:02:03", "62:03"],
    ["9:5", "9:5"],
    ["10:31-10:40", "10:31"],
  ])("읽기 결과의 시점 표기를 mm:ss로 맞춘다: %s", (input, expected) => {
    expect(normalizeTime(input)).toBe(expected);
  });
});

describe("S_Info 요청문 (수용 기준 24)", () => {
  test("경로, 백테스트 부탁, 임의로 정하지 말라는 지시, 주장 성과와 비교를 담는다", () => {
    const path = "C:\\Users\\justs\\Dev\\UtubetoMD\\output\\FTeWElC_TN4.md";
    const text = requestText(path, 2);
    expect(text).toContain(path);
    expect(text).toMatch(/S_Info의 원자료로.*전략 2개를 백테스트/);
    expect(text).toMatch(/"영상에 없음"이나 "모호".*임의로 정하지 말고 먼저 나에게 물어봐/);
    expect(text).toMatch(/주장 성과와 나란히/);
  });
});

describe("저장된 문서를 다시 열 때 머리 읽기 (수용 기준 2·7)", () => {
  const saved = renderDocument(resolved, meta);

  test("앱이 쓴 문서에서 변환일, 채널, 길이, 개수, 전략 수를 읽는다", () => {
    expect(parseDocumentHeader(saved)).toEqual({
      converted: "2026-12-15",
      channel: "알고 투자",
      durationMinutes: 16,
      counts: { ownerChecked: 1, ambiguous: 1, notInVideo: 8 },
      strategyCount: 1,
    });
  });

  test("따옴표가 든 채널 이름도 그대로 읽는다", () => {
    const quoted = renderDocument({ ...resolved, channel: '알고 "투자" \\ 방' }, meta);
    expect(parseDocumentHeader(quoted).channel).toBe('알고 "투자" \\ 방');
  });

  test("편집기가 줄바꿈을 윈도우식(CRLF)으로 바꿔 저장해도 같은 값을 읽는다", () => {
    expect(parseDocumentHeader(saved.replaceAll("\n", "\r\n"))).toEqual(parseDocumentHeader(saved));
  });

  test("사장이 머리를 지웠으면 머리에서 읽는 값은 비어 있고, 전략 수는 본문에서 센다", () => {
    const body = saved.replace(/^---\n[\s\S]*?\n---\n\n/, "");
    expect(parseDocumentHeader(body)).toEqual({ strategyCount: 1 });
  });

  test("개수 칸이 숫자가 아니면 개수를 모른다고 본다", () => {
    const broken = saved.replace("owner_checked: 1", "owner_checked: 많이");
    expect(parseDocumentHeader(broken).counts).toBeUndefined();
  });

  test("전략 수를 알 수 없으면 요청문은 개수 없이 부탁한다", () => {
    const text = requestText("C:\\x.md", null);
    expect(text).toContain("문서: C:\\x.md");
    expect(text).toMatch(/문서에 있는 전략을 백테스트/);
    expect(text).not.toMatch(/\d+개/);
  });
});

describe("전략 문서의 모델 기록 (수용 기준 20)", () => {
  test("단계마다 쓴 모델을 머리에 적고, 대체 모델로 넘어간 단계에 표시한다", () => {
    const md = renderDocument(resolved, {
      ...meta,
      models: { reading1: "gemini-4-hydrogen", reading2: "gemini-3.5-flash-lite", comparing: "gemini-4-hydrogen" },
      fellBack: ["reading2"],
    });
    expect(md).toContain(
      'models: "1차 읽기 gemini-4-hydrogen, 2차 읽기 gemini-3.5-flash-lite (대체 모델), 비교 gemini-4-hydrogen"',
    );
    expect(md.indexOf("models:")).toBeLessThan(md.indexOf("owner_checked:"));
  });

  test("모델 기록이 없으면 그 줄을 쓰지 않는다", () => {
    expect(renderDocument(resolved, meta)).not.toContain("models:");
  });
});

describe("대체 모델을 썼다는 경고 (수용 기준 36)", () => {
  const used = { models: { reading1: "gemini-3.5-flash-lite", reading2: "gemini-3.5-flash-lite", comparing: "gemini-4-hydrogen" } };

  test("경고 문장은 대체 모델로 처리한 단계와 모델 이름, 직접 대조하라는 안내를 담는다", () => {
    const text = fallbackWarning(used.models, ["reading1", "reading2"])!;
    expect(text).toContain("1차 읽기, 2차 읽기");
    expect(text).toContain("gemini-3.5-flash-lite");
    expect(text).not.toContain("비교");
    expect(text).toContain("두 번 읽은 값이 같아도 틀렸을 수 있습니다");
    expect(text).toContain("영상 시점으로 직접 대조");
  });

  test("대체 모델이 처리한 단계가 없으면 경고가 없다", () => {
    expect(fallbackWarning(used.models, [])).toBeNull();
    expect(fallbackWarning(undefined, undefined)).toBeNull();
  });

  test("문서 첫 안내문 아래에 인용문으로 적는다", () => {
    const md = renderDocument(resolved, { ...meta, ...used, fellBack: ["reading1", "reading2"] });
    const warning = fallbackWarning(used.models, ["reading1", "reading2"])!;
    expect(md).toContain(`> ⚠ ${warning}`);
    expect(md.indexOf("> ⚠")).toBeGreaterThan(md.indexOf("성과 수치는 출연자 주장이며"));
    expect(md.indexOf("> ⚠")).toBeLessThan(md.indexOf("## 전략 1."));
  });

  test("넘어간 단계가 없으면 문서에 경고를 쓰지 않는다", () => {
    expect(renderDocument(resolved, { ...meta, ...used, fellBack: [] })).not.toContain("⚠ 대체 모델");
    expect(renderDocument(resolved, meta)).not.toContain("> ⚠");
  });
});
