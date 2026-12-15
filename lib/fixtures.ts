// 테스트에서 쓰는 가짜 읽기 결과.
import type { Alignment, Entry, Reading, StrategyAlignment, StrategyReading } from "@/lib/types";

export function entry(value: string, time = "10:31", extra: Partial<Entry> = {}): Entry {
  return { value, time, source: "speech", ...extra };
}

export function strategy(over: Partial<StrategyReading> = {}): StrategyReading {
  return { name: "알트코인 듀얼 모멘텀", rules: {}, extras: [], formulas: [], claims: [], ...over };
}

export function reading(...strategies: StrategyReading[]): Reading {
  return { title: "코인 돈 버는 법 3가지", channel: "알고 투자", strategies };
}

export function pairing(over: Partial<StrategyAlignment> = {}): StrategyAlignment {
  return { first: 0, second: 0, rules: {}, extras: [], formulas: [], claims: [], ...over };
}

export function aligned(...strategies: StrategyAlignment[]): Alignment {
  return { strategies };
}
