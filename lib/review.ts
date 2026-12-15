import { timeToSeconds } from "@/lib/document";
import {
  NOT_IN_VIDEO,
  RULE_FIELDS,
  type Alignment,
  type Decision,
  type Decisions,
  type DocEntry,
  type Draft,
  type DraftStrategy,
  type Entry,
  type LabeledEntry,
  type Pair,
  type Reading,
  type Resolved,
  type ReviewItem,
  type Section,
  type Slot,
  type StrategyReading,
} from "@/lib/types";

const CUSTOM_MAX = 300;

// ── 같은 값인지 ──────────────────────────────────────────────

const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/(\d),(?=\d{3})/g, "$1")
    .replace(/\s+/g, "")
    .replace(/\.$/, "");

/** 숫자와 부호, 만·억, 기간·비율 단위를 나온 순서대로 적는다. 다르면 같은 값이 아니다. */
function numbers(text: string): string {
  const plain = text.normalize("NFKC").replace(/(\d),(?=\d{3})/g, "$1");
  // "-5%"의 -는 부호지만 "3-6개월", "t-14"의 -는 아니다.
  return [...plain.matchAll(/((?<![\w.~])[-−])?(\d+(?:\.\d+)?)\s*([만억조])?\s*(개월|주일|주|일|년|월|시간|분|%)?/g)]
    .map(([, sign, value, scale = "", unit = ""]) => `${sign ? "-" : ""}${Number(value)}${scale}${unit}`)
    .join(" ");
}

const OPPOSITES: [RegExp, RegExp][] = [
  [/(?<![순상하단범])위(?![험해원치])/, /아래/],
  [/이상/, /이하/],
  [/초과/, /미만/],
  [/상위/, /하위/],
  [/상회/, /하회/],
  [/높/, /낮/],
  [/[<≤]/, /[>≥]/],
];

function opposite(a: string, b: string): boolean {
  return OPPOSITES.some(([x, y]) => {
    const only = (text: string) => (x.test(text) ? (y.test(text) ? 0 : 1) : y.test(text) ? -1 : 0);
    return only(a) * only(b) === -1;
  });
}

/** AI가 "같은 뜻"이라고 해도 숫자·단위·방향이 다르면 다른 값으로 본다. */
function sameValue(a: string, b: string, verdict: boolean | undefined): boolean {
  if (normalize(a) === normalize(b)) return true;
  if (numbers(a) !== numbers(b) || opposite(a, b)) return false;
  return verdict === true;
}

// ── 두 읽기 → 초안 ──────────────────────────────────────────

/** 짝짓기 결과가 틀려도 읽은 항목이 사라지거나 두 번 들어가지 않게 다시 맞춘다. */
function complete<T extends { first: number | null; second: number | null }>(
  pairs: T[],
  firstCount: number,
  secondCount: number,
  blank: (first: number | null, second: number | null) => T,
): T[] {
  const used = [new Set<number>(), new Set<number>()];
  const claim = (index: number | null, count: number, side: 0 | 1) => {
    if (index === null || !Number.isInteger(index) || index < 0 || index >= count || used[side].has(index)) return null;
    used[side].add(index);
    return index;
  };
  const result: T[] = [];
  for (const pair of pairs) {
    const first = claim(pair.first, firstCount, 0);
    const second = claim(pair.second, secondCount, 1);
    if (first !== null || second !== null) result.push({ ...pair, first, second });
  }
  for (let i = 0; i < firstCount; i++) if (!used[0].has(i)) result.push(blank(i, null));
  for (let i = 0; i < secondCount; i++) if (!used[1].has(i)) result.push(blank(null, i));
  return result;
}

const present = <T extends Entry>(entry: T | undefined): T | undefined =>
  entry && entry.value.trim() && entry.value.trim() !== NOT_IN_VIDEO ? entry : undefined;

const shortQuote = (quote: string | undefined) => quote?.split("\n").slice(0, 3).join("\n").slice(0, 200);

export function buildDraft(first: Reading, second: Reading, alignment: Alignment): Draft {
  const items: ReviewItem[] = [];
  let agreedCount = 0;

  function slot(
    strategyName: string,
    section: Section,
    label: string,
    a: Entry | undefined,
    b: Entry | undefined,
    same: boolean,
  ): Slot {
    const base = a ?? b;
    if (!base) return { kind: "none", label };
    const time = [a?.time, b?.time].find((t) => t && timeToSeconds(t) !== null) ?? base.time;
    const ambiguity = a?.ambiguity ?? b?.ambiguity;

    if (a && b && same && !ambiguity) {
      agreedCount += 1;
      return { kind: "agreed", label, entry: { value: base.value, time, source: base.source } };
    }

    const values = [a?.value, b?.value].filter((v): v is string => v !== undefined);
    const differ = !(a && b && same);
    const interpretations = ambiguity
      ? [
          ...new Set([
            ...(a?.ambiguity?.interpretations ?? []),
            ...(b?.ambiguity?.interpretations ?? []),
            ...(differ || !ambiguity.interpretations.length ? values : []),
          ]),
        ]
      : [];
    const id = `i${items.length + 1}`;
    const secondTime = b && b.time !== time && timeToSeconds(b.time) !== null ? b.time : undefined;
    items.push({
      id,
      strategyName,
      section,
      label,
      reason: ambiguity ? "ambiguous" : "mismatch",
      source: base.source,
      time,
      secondTime,
      secondRead: b?.value ?? null,
      quote: shortQuote(a?.quote ?? b?.quote),
      first: a?.value ?? null,
      second: b ? (a && same ? a.value : b.value) : null,
      interpretations,
      why: ambiguity?.why,
    });
    return { kind: "review", label, itemId: id };
  }

  const strategies = complete(
    alignment.strategies,
    first.strategies.length,
    second.strategies.length,
    (f, s) => ({ first: f, second: s, rules: {}, extras: [], formulas: [], claims: [] }),
  ).map((match, index): DraftStrategy => {
    const a: StrategyReading | undefined = match.first === null ? undefined : first.strategies[match.first];
    const b: StrategyReading | undefined = match.second === null ? undefined : second.strategies[match.second];
    const name = (a ?? b)!.name;
    const title = `전략 ${index + 1} ${name}`;

    const list = <T extends Entry>(
      section: Section,
      pairs: Pair[],
      left: T[],
      right: T[],
      label: (entry: T, position: number) => string,
    ) =>
      complete(pairs, left.length, right.length, (f, s) => ({ first: f, second: s, same: false }))
        .map((pair, position) => {
          const x = present(pair.first === null ? undefined : left[pair.first]);
          const y = present(pair.second === null ? undefined : right[pair.second]);
          if (!x && !y) return null;
          // 목록 항목은 이름까지 같아야 AI 판정 없이 같다고 본다.
          const identical =
            x && y && normalize(label(x, position)) === normalize(label(y, position)) && normalize(x.value) === normalize(y.value);
          const same = Boolean(identical) || Boolean(x && y && pair.same && sameValue(x.value, y.value, true));
          return slot(title, section, label((x ?? y)!, position), x, y, same);
        })
        .filter((s): s is Slot => s !== null);

    const labeled = (entry: LabeledEntry) => entry.label;

    return {
      name,
      rules: RULE_FIELDS.map(([key, label]) => {
        const x = present(a?.rules[key]);
        const y = present(b?.rules[key]);
        return slot(title, "rule", label, x, y, Boolean(x && y && sameValue(x.value, y.value, match.rules[key])));
      }),
      extras: list("extra", match.extras, a?.extras ?? [], b?.extras ?? [], labeled),
      formulas: list("formula", match.formulas, a?.formulas ?? [], b?.formulas ?? [], (_, i) => `수식 ${i + 1}`),
      claims: list("claim", match.claims, a?.claims ?? [], b?.claims ?? [], labeled),
    };
  });

  return {
    title: first.title || second.title,
    channel: first.channel || second.channel,
    strategies,
    items,
    agreedCount,
  };
}

// ── 사장이 고른 결과 → 문서 내용 ─────────────────────────────

function decided(item: ReviewItem, decision: Decision | undefined): decision is Decision {
  if (!decision) return false;
  switch (decision.choice) {
    case "first":
    case "second":
      return item.reason === "mismatch";
    case "custom":
      return typeof decision.value === "string" && decision.value.trim().length > 0 && decision.value.length <= CUSTOM_MAX;
    case "ambiguous":
      return true;
    case "interpretation":
      return item.reason === "ambiguous" && item.interpretations[decision.index] !== undefined;
    default:
      return false;
  }
}

function chosen(
  item: ReviewItem,
  decision: Decision,
): { value: string; mark: DocEntry["mark"]; note?: string; time?: string } {
  const { first, second, secondTime } = item;
  const both = first !== null && second !== null && first !== second ? `${first} 또는 ${second}` : (first ?? second ?? NOT_IN_VIDEO);
  switch (decision.choice) {
    case "first":
      return { value: first ?? NOT_IN_VIDEO, mark: "confirmed" };
    case "second":
      return { value: second ?? NOT_IN_VIDEO, mark: "confirmed", time: secondTime };
    case "custom":
      return { value: decision.value.trim(), mark: "confirmed" };
    case "interpretation": {
      const picked = item.interpretations[decision.index];
      if (picked === first) return { value: picked, mark: "confirmed" };
      if (picked === second) return { value: picked, mark: "confirmed", time: secondTime };
      // 두 값이 다르면 고른 해석만이 조건이다. 읽은 값은 참고로 남긴다.
      const split = first !== null && second !== null && first !== second;
      return { value: split ? `${picked} (읽은 값: ${both})` : `${both} (${picked})`, mark: "confirmed" };
    }
    case "ambiguous":
      return {
        value: both,
        mark: "ambiguous",
        note:
          item.why ??
          (first === null || second === null ? "한 번의 읽기에서만 나왔습니다" : "1차와 2차 읽기가 다릅니다"),
      };
  }
}

export function resolveDraft(draft: Draft, decisions: Decisions): Resolved {
  const left = draft.items.filter((item) => !decided(item, decisions[item.id])).length;
  if (left > 0) throw new Error(`확인할 곳이 ${left}곳 남았습니다. 모두 골라 주세요.`);

  const items = new Map(draft.items.map((item) => [item.id, item]));
  const entries = (slots: Slot[], keepEmpty: boolean): DocEntry[] =>
    slots.flatMap((slot): DocEntry[] => {
      if (slot.kind === "none") return [{ label: slot.label, value: NOT_IN_VIDEO, time: "", mark: null }];
      if (slot.kind === "agreed") {
        return [{ label: slot.label, value: slot.entry.value, time: slot.entry.time, mark: null }];
      }
      const item = items.get(slot.itemId)!;
      const result = chosen(item, decisions[item.id]);
      // 목록(기타 조건·수식·주장)에서 "없음"을 고르면 항목을 뺀다.
      if (result.value === NOT_IN_VIDEO && !keepEmpty) return [];
      return [{ label: slot.label, ...result, time: result.time ?? item.time }];
    });

  const strategies = draft.strategies.map((strategy) => ({
    name: strategy.name,
    rules: entries(strategy.rules, true),
    extras: entries(strategy.extras, false),
    formulas: entries(strategy.formulas, false),
    claims: entries(strategy.claims, false),
  }));

  const records = draft.items.map((item) => {
    const decision = decisions[item.id];
    const reads = `1차 ${item.first ?? NOT_IN_VIDEO} · 2차 ${item.secondRead ?? NOT_IN_VIDEO}`;
    return {
      time: item.time,
      where: `${item.strategyName} · ${item.label}`,
      reads: item.reason === "mismatch" ? reads : `영상이 모호함(${item.why}) · ${reads}`,
      choice: decision.choice === "ambiguous" ? "모호한 채로 남김" : `사장 확인 ${chosen(item, decision).value}`,
    };
  });

  const ambiguous = draft.items.filter((item) => decisions[item.id].choice === "ambiguous").length;
  return {
    title: draft.title,
    channel: draft.channel,
    strategies,
    records,
    counts: {
      ownerChecked: draft.items.length - ambiguous,
      ambiguous,
      notInVideo: strategies.flatMap((s) => s.rules).filter((r) => r.value === NOT_IN_VIDEO).length,
    },
  };
}
