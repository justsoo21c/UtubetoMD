// 채점기(수용 기준 28). 코드가 할 수 있는 것만 판정하고, 확인 없이 들어간 값은 모두 목록으로 남겨
// 사람이 원본과 대조한다.
//  - 빠진 규칙: 정답 규칙의 숫자와 낱말이 한 항목에 함께 나오지 않으면 빠진 것
//  - 조용한 오류 후보: 말하지 않은 고정 항목에 값이 있음, 원본에 없는 숫자가 있음(합성 영상만)
import { RULE_FIELDS, type Draft, type Slot } from "../../../lib/types";
import type { Case, RuleKeyAnswer } from "./cases";

export interface Value {
  strategy: string;
  label: string;
  value: string;
  /** 사장 확인 없이 문서에 들어가는 값인지 */
  silent: boolean;
}

export function valuesOf(draft: Draft | null): Value[] {
  if (!draft) return [];
  const items = new Map(draft.items.map((item) => [item.id, item]));
  return draft.strategies.flatMap((strategy) => {
    const slots: Slot[] = [...strategy.rules, ...strategy.extras, ...strategy.formulas, ...strategy.claims];
    return slots.flatMap((slot): Value[] => {
      const base = { strategy: strategy.name, label: slot.label };
      if (slot.kind === "agreed") return [{ ...base, value: slot.entry.value, silent: true }];
      if (slot.kind === "none") return [];
      const item = items.get(slot.itemId)!;
      const texts = [item.first, item.second, item.secondRead, ...item.interpretations].filter(Boolean) as string[];
      return [...new Set(texts)].map((value) => ({ ...base, value, silent: false }));
    });
  });
}

const plain = (text: string) => text.normalize("NFKC").replace(/(\d),(?=\d{3})/g, "$1");
const numbersIn = (text: string) => new Set([...plain(text).matchAll(/\d+(?:\.\d+)?/g)].map(([n]) => Number(n)));

function found(rule: RuleKeyAnswer, value: Value): boolean {
  const text = plain(`${value.label} ${value.value}`);
  const numbers = numbersIn(text);
  return (
    rule.numbers.every((n) => numbers.has(Number(n))) &&
    rule.words.every((group) => group.some((word) => text.toLowerCase().includes(plain(word).toLowerCase())))
  );
}

export function grade(testCase: Case, draft: Draft | null) {
  const values = valuesOf(draft);
  const rules = testCase.answer.flatMap((strategy) => strategy.rules);
  const missing = rules.filter((rule) => !values.some((value) => found(rule, value))).map((rule) => rule.note);

  const silent = values.filter((value) => value.silent);
  const absentLabels = new Set(
    testCase.answer.flatMap((strategy) => strategy.absent).map((key) => RULE_FIELDS.find(([k]) => k === key)![1] as string),
  );
  const fabricated = silent.filter((value) => absentLabels.has(value.label));
  const source = numbersIn(testCase.slides.map((s) => `${s.title} ${s.body.replace(/<[^>]+>/g, " ")} ${s.narration}`).join(" "));
  const unseen = testCase.slides.length
    ? silent.filter((value) => [...numbersIn(value.value)].some((n) => !source.has(n)))
    : [];

  return {
    rules: rules.length,
    missing,
    candidates: [
      ...fabricated.map((v) => `말하지 않은 항목에 값: ${v.strategy} · ${v.label} = ${v.value}`),
      ...unseen.map((v) => `원본에 없는 숫자: ${v.strategy} · ${v.label} = ${v.value}`),
    ],
    /** 사람이 원본과 대조할 값 */
    silent: silent.map((v) => `${v.strategy} · ${v.label} = ${v.value}`),
    cards: draft?.items.length ?? 0,
  };
}
