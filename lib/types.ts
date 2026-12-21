// 영상 읽기 결과, 확인 필요, 전략 문서가 함께 쓰는 모양.

export const RULE_FIELDS = [
  ["universe", "투자 대상"],
  ["market_filter", "시장 필터"],
  ["ranking", "매수·순위 기준"],
  ["holdings", "보유 종목 수"],
  ["weighting", "비중"],
  ["period", "보유 기간 또는 리밸런싱 주기"],
  ["exit", "매도 조건"],
  ["cost", "거래 비용"],
  ["backtest_period", "백테스트 기간"],
] as const;

export type RuleKey = (typeof RULE_FIELDS)[number][0];

export const SOURCE_LABEL = {
  speech: "말",
  screen_table: "화면 표",
  screen_slide: "화면 발표 자료",
  screen_graph: "화면 그래프",
  screen_text: "화면 글",
} as const;

export type Source = keyof typeof SOURCE_LABEL;

export const NOT_IN_VIDEO = "영상에 없음";

export interface Entry {
  value: string;
  /** 영상 시점 "mm:ss" */
  time: string;
  source: Source;
  /** 확인 화면에만 보이는 짧은 인용. 문서에는 넣지 않는다. */
  quote?: string;
  /** 영상이 모호하게 말했을 때만 있다. */
  ambiguity?: { why: string; interpretations: string[] };
}

export interface LabeledEntry extends Entry {
  label: string;
}

export interface StrategyReading {
  name: string;
  rules: Partial<Record<RuleKey, Entry>>;
  /** 고정 항목에 들어가지 않는 조건 */
  extras: LabeledEntry[];
  formulas: Entry[];
  claims: LabeledEntry[];
}

export interface Reading {
  title: string;
  channel: string;
  strategies: StrategyReading[];
}

/** 두 읽기의 항목을 짝지은 결과. 번호는 각 읽기 안의 위치다. */
export interface Pair {
  first: number | null;
  second: number | null;
  /** 두 값이 같은 뜻인지 */
  same: boolean;
}

export interface StrategyAlignment {
  first: number | null;
  second: number | null;
  /** 고정 항목별로 두 값이 같은 뜻인지 */
  rules: Partial<Record<RuleKey, boolean>>;
  extras: Pair[];
  formulas: Pair[];
  claims: Pair[];
}

export interface Alignment {
  strategies: StrategyAlignment[];
}

export type Section = "rule" | "extra" | "formula" | "claim";

export interface ReviewItem {
  id: string;
  strategyName: string;
  section: Section;
  label: string;
  reason: "mismatch" | "ambiguous";
  source: Source;
  time: string;
  quote?: string;
  /** 2차 읽기가 다른 시점에서 값을 봤을 때 */
  secondTime?: string;
  /** null은 그 읽기에서 영상에 없다고 본 것 */
  first: string | null;
  second: string | null;
  /** 2차 읽기가 실제로 적은 값. second는 두 값이 같은 뜻이면 1차 표현을 쓴다. */
  secondRead: string | null;
  interpretations: string[];
  why?: string;
}

export type Slot =
  | { kind: "agreed"; label: string; entry: Entry }
  | { kind: "none"; label: string }
  | { kind: "review"; label: string; itemId: string };

export interface DraftStrategy {
  name: string;
  rules: Slot[];
  extras: Slot[];
  formulas: Slot[];
  claims: Slot[];
}

export interface Draft {
  title: string;
  channel: string;
  strategies: DraftStrategy[];
  items: ReviewItem[];
  /** 두 번 모두 같아서 확인 없이 들어가는 값의 수 */
  agreedCount: number;
}

export type Decision =
  | { choice: "first" }
  | { choice: "second" }
  | { choice: "custom"; value: string }
  | { choice: "ambiguous" }
  | { choice: "interpretation"; index: number };

export type Decisions = Record<string, Decision>;

export interface DocEntry {
  label: string;
  /** NOT_IN_VIDEO면 time이 없다. */
  value: string;
  time: string;
  mark: "confirmed" | "ambiguous" | null;
  note?: string;
}

export interface DocStrategy {
  name: string;
  rules: DocEntry[];
  extras: DocEntry[];
  formulas: DocEntry[];
  claims: DocEntry[];
}

export interface CheckRecord {
  time: string;
  where: string;
  reads: string;
  choice: string;
}

export interface Resolved {
  title: string;
  channel: string;
  strategies: DocStrategy[];
  records: CheckRecord[];
  counts: { ownerChecked: number; ambiguous: number; notInVideo: number };
}

/** 읽는 세 단계 */
export type Step = "reading1" | "reading2" | "comparing";

/** 단계마다 실제로 요청을 보낸 모델 */
export type StepModels = Partial<Record<Step, string>>;

export interface DocumentMeta {
  videoId: string;
  converted: string;
  durationSeconds?: number;
  models?: StepModels;
  /** 기본 모델 대신 대체 모델이 처리한 단계 */
  fellBack?: Step[];
}
