import {
  NOT_IN_VIDEO,
  type DocEntry,
  type DocStrategy,
  type DocumentMeta,
  type Resolved,
  type Step,
  type StepModels,
} from "@/lib/types";

const TIME = /^(\d{1,2}):([0-5]\d)$/;

/** "[00:10:31]", "1:02:03" 같은 표기를 "mm:ss"로 맞춘다. 모르는 표기는 그대로 둔다. */
export function normalizeTime(value: string): string {
  const match = value.match(/^\s*\[?\s*(?:(\d{1,2}):)?(\d{1,3}):(\d{2})/);
  if (!match) return value.trim();
  const [, hours, minutes, seconds] = match;
  const total = Number(hours ?? 0) * 60 + Number(minutes);
  return `${String(total).padStart(2, "0")}:${seconds}`;
}

export function timeToSeconds(time: string): number | null {
  const match = time.match(TIME);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** 시점이 mm:ss이고 영상 안인지 */
export function isTimeInVideo(time: string, durationSeconds: number | undefined): boolean {
  // 길이는 토큰 수로 가늠한 값이라 5%와 5초의 여유를 둔다. 길이를 모르면 60분까지 본다.
  const limit = durationSeconds ? durationSeconds * 1.05 + 5 : 3600;
  const seconds = timeToSeconds(time);
  return seconds !== null && seconds <= limit;
}

/** 영상에서 온 모든 값에 영상 안의 시점이 있어야 저장한다. */
function assertTimes(resolved: Resolved, durationSeconds: number | undefined) {
  for (const strategy of resolved.strategies) {
    for (const item of [...strategy.rules, ...strategy.extras, ...strategy.formulas, ...strategy.claims]) {
      if (item.value === NOT_IN_VIDEO) continue;
      if (!isTimeInVideo(item.time, durationSeconds)) {
        throw new Error(
          `영상 시점이 없거나 잘못된 값이 있어 저장하지 않았습니다: ${strategy.name} ${item.label} "${item.value}" (${item.time || "시점 없음"})`,
        );
      }
    }
  }
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const cell = (text: string) => oneLine(text).replaceAll("|", "\\|");
const yaml = (text: string) => `"${oneLine(text).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

function marked(item: DocEntry, text: (value: string) => string = oneLine): string {
  const value = text(item.value);
  if (item.mark === "confirmed") return `${value} (사장 확인)`;
  if (item.mark === "ambiguous") return `${value} — ⚠ 모호${item.note ? `: ${text(item.note)}` : ""}`;
  return value;
}

const stamp = (item: DocEntry) => (item.value === NOT_IN_VIDEO ? "" : `[${item.time}]`);

function strategySection(strategy: DocStrategy, index: number): string {
  const rows = [...strategy.rules, ...strategy.extras].map((item) => {
    const time = stamp(item);
    return `| ${cell(item.label)} | ${marked(item, cell)} |${time ? ` ${time} |` : " |"}`;
  });
  const parts = [
    `## 전략 ${index + 1}. ${oneLine(strategy.name)}`,
    ["| 항목 | 규칙 | 영상 시점 |", "|---|---|---|", ...rows].join("\n"),
  ];
  if (strategy.formulas.length > 0) {
    const lines = strategy.formulas.map(
      (item) => `${marked(item, (value) => oneLine(value).replaceAll("```", "'''"))}    ${stamp(item)}`,
    );
    parts.push("### 수식", ["```text", ...lines, "```"].join("\n"));
  }
  if (strategy.claims.length > 0) {
    const lines = strategy.claims.map((item) => {
      // 모호 표시는 시점 뒤에 붙인다.
      const [value, warning] = marked(item).split(" — ⚠ ");
      return `- ${oneLine(item.label)}: ${value} ${stamp(item)}${warning ? ` — ⚠ ${warning}` : ""}`.replace(/ +$/, "");
    });
    parts.push("### 출연자 주장 성과", "출연자 주장이며 검증하지 않음.", lines.join("\n"));
  }
  return parts.join("\n\n");
}

const STEP_LABEL: [Step, string][] = [
  ["reading1", "1차 읽기"],
  ["reading2", "2차 읽기"],
  ["comparing", "비교"],
];

/** "1차 읽기 모델, 2차 읽기 모델 (대체 모델), 비교 모델". 기록이 없으면 null */
function modelsLine(meta: DocumentMeta): string | null {
  const used = STEP_LABEL.flatMap(([step, label]) => {
    const model = meta.models?.[step];
    return model ? [`${label} ${model}${meta.fellBack?.includes(step) ? " (대체 모델)" : ""}`] : [];
  });
  return used.length > 0 ? used.join(", ") : null;
}

/** 대체 모델이 처리한 단계가 있을 때의 경고 문장. 화면과 문서가 같은 문장을 쓴다. 없으면 null */
export function fallbackWarning(models: StepModels | undefined, fellBack: Step[] = []): string | null {
  const steps = STEP_LABEL.filter(([step]) => fellBack.includes(step));
  if (steps.length === 0) return null;
  const names = [...new Set(steps.flatMap(([step]) => models?.[step] ?? []))];
  return [
    `대체 모델로 처리한 단계: ${steps.map(([, label]) => label).join(", ")}${names.length ? ` (${names.join(", ")})` : ""}.`,
    "대체 모델은 화면 표를 덜 정확하게 읽을 수 있고, 두 번 읽은 값이 같아도 틀렸을 수 있습니다(예: 값이 엉뚱한 항목 칸에 들어감).",
    "확인 카드가 없는 값도 영상 시점으로 직접 대조해 주세요.",
  ].join(" ");
}

export function renderDocument(resolved: Resolved, meta: DocumentMeta): string {
  assertTimes(resolved, meta.durationSeconds);
  const models = modelsLine(meta);
  const warning = fallbackWarning(meta.models, meta.fellBack);
  const front = [
    "---",
    `title: ${yaml(resolved.title)}`,
    `source_url: https://youtu.be/${meta.videoId}`,
    `video_id: ${meta.videoId}`,
    ...(resolved.channel ? [`channel: ${yaml(resolved.channel)}`] : []),
    ...(meta.durationSeconds ? [`duration: "약 ${Math.max(1, Math.round(meta.durationSeconds / 60))}분"`] : []),
    `converted: ${meta.converted}`,
    "method: 두 번 읽기 비교",
    ...(models ? [`models: ${yaml(models)}`] : []),
    `owner_checked: ${resolved.counts.ownerChecked}`,
    `ambiguous: ${resolved.counts.ambiguous}`,
    `not_in_video: ${resolved.counts.notInVideo}`,
    "---",
  ].join("\n");

  const records =
    resolved.records.length > 0
      ? resolved.records
          .map((r) => `- [${r.time}] ${oneLine(r.where)}: ${oneLine(r.reads)} → ${oneLine(r.choice)}`)
          .join("\n")
      : "- 두 번 읽은 결과가 모두 같았고 영상이 모호하게 말한 곳도 없었습니다.";

  return [
    front,
    `# ${oneLine(resolved.title)}`,
    "이 문서는 영상의 전략 규칙과 수식만 옮겼습니다. 성과 수치는 출연자 주장이며 검증하지 않았습니다.",
    ...(warning ? [`> ⚠ ${warning}`] : []),
    ...resolved.strategies.map(strategySection),
    "## 확인 기록",
    records,
  ]
    .join("\n\n")
    .concat("\n");
}

/** 저장된 문서의 머리(맨 위 --- 사이)에서 읽을 수 있는 값. 사장이 문서를 고쳤으면 일부가 없을 수 있다. */
export interface DocumentHeader {
  converted?: string;
  channel?: string;
  durationMinutes?: number;
  counts?: { ownerChecked: number; ambiguous: number; notInVideo: number };
  strategyCount: number;
}

export function parseDocumentHeader(markdown: string): DocumentHeader {
  // 편집기가 줄바꿈을 CRLF로 바꿔 저장했어도 읽는다.
  const text = markdown.replaceAll("\r\n", "\n");
  const front = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/)?.[1] ?? "";
  const field = (key: string) => front.match(new RegExp(`^${key}: (.*)$`, "m"))?.[1].trim();
  // 문서를 쓸 때 yaml()이 \와 "를 \로 가렸으므로 같은 규칙으로 되돌린다.
  const quoted = (value: string | undefined) => {
    const inner = value?.match(/^"(.*)"$/)?.[1];
    return inner === undefined ? undefined : inner.replace(/\\(["\\])/g, "$1");
  };
  const count = (key: string) => {
    const value = field(key);
    return value !== undefined && /^\d+$/.test(value) ? Number(value) : undefined;
  };

  const converted = field("converted");
  const minutes = quoted(field("duration"))?.match(/(\d+)분/)?.[1];
  const [ownerChecked, ambiguous, notInVideo] = [count("owner_checked"), count("ambiguous"), count("not_in_video")];

  return {
    ...(converted && /^\d{4}-\d{2}-\d{2}$/.test(converted) ? { converted } : {}),
    ...(quoted(field("channel")) ? { channel: quoted(field("channel")) } : {}),
    ...(minutes ? { durationMinutes: Number(minutes) } : {}),
    ...(ownerChecked !== undefined && ambiguous !== undefined && notInVideo !== undefined
      ? { counts: { ownerChecked, ambiguous, notInVideo } }
      : {}),
    strategyCount: (text.match(/^## 전략 \d+\./gm) ?? []).length,
  };
}

/** S_Info의 Claude에 붙여 넣는 백테스트 요청문. 전략 수를 모르면(사장이 문서를 고친 경우) 개수 없이 부탁한다. */
export function requestText(documentPath: string, strategyCount: number | null): string {
  const strategies = strategyCount ? `전략 ${strategyCount}개를` : "전략을";
  return [
    `아래 전략 문서를 읽고, S_Info의 원자료로 문서에 있는 ${strategies} 백테스트해 줘. 문서에 "영상에 없음"이나 "모호"로 적힌 조건은 임의로 정하지 말고 먼저 나에게 물어봐. 결과는 영상의 주장 성과와 나란히 보여 줘.`,
    `문서: ${documentPath}`,
  ].join("\n");
}
