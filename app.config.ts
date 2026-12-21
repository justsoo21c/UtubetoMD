// 사장이 바꿀 수 있는 값. 바꾼 뒤에는 앱을 다시 켠다. 범위를 벗어나면 앱이 켜질 때 알려 준다.
export const settings = {
  /** 1차 읽기, 2차 읽기, 두 결과 비교에 쓰는 Gemini 모델 */
  firstReadModel: "gemini-4-hydrogen",
  secondReadModel: "gemini-4-hydrogen",
  compareModel: "gemini-4-hydrogen",
  /** 위 모델이 과부하(503)나 하루 한도로 거절할 때 그 단계만 대신 처리하는 모델. 같은 이름이면 넘어가지 않는다 */
  fallbackModel: "gemini-3.5-flash-lite",
  /** 분당 사용 한도에 걸렸을 때 기다렸다 한 번 다시 요청하기까지의 시간(초). 10–300 */
  quotaWaitSeconds: 60,
  /** 받는 영상의 최대 길이(분). 1–60 */
  maxVideoMinutes: 60,
  /** 영상 1초가 차지하는 토큰 수. 길이를 가늠하는 데 쓴다(2026-12-15 측정 101–105). 90–120 */
  tokensPerSecond: 104,
  /** 한 번 읽기를 기다리는 최대 시간(분). 1–60 */
  readTimeoutMinutes: 20,
  /** 출시 후 점검 기간(일). 7–365 */
  postReleaseDays: 30,
  /** 출시 후 점검 합격에 필요한, 요청문까지 복사한 문서 수. 1–100 */
  postReleaseMinCopied: 3,
  /** 그중 저장 뒤 바뀌지 않아야 하는 비율(%). 0–100 */
  postReleaseMinUnchangedPercent: 80,
};

export type Settings = typeof settings;

const RANGES = {
  quotaWaitSeconds: [10, 300],
  maxVideoMinutes: [1, 60],
  tokensPerSecond: [90, 120],
  readTimeoutMinutes: [1, 60],
  postReleaseDays: [7, 365],
  postReleaseMinCopied: [1, 100],
  postReleaseMinUnchangedPercent: [0, 100],
} as const;

export function checkSettings(value: Settings): Settings {
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    const actual = value[key as keyof typeof RANGES];
    if (!Number.isFinite(actual) || actual < min || actual > max) {
      throw new Error(`app.config.ts의 ${key}는 ${min}–${max} 사이여야 합니다. 지금 값: ${actual}`);
    }
  }
  for (const key of ["firstReadModel", "secondReadModel", "compareModel", "fallbackModel"] as const) {
    if (!value[key].startsWith("gemini-")) {
      throw new Error(`app.config.ts의 ${key}는 Gemini 모델 이름이어야 합니다. 지금 값: ${value[key]}`);
    }
  }
  return value;
}
