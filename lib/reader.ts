// 영상 읽기 서비스와 앱 사이의 약속. 실제 구현은 gemini.ts에 있다.
import type { Alignment, Reading } from "@/lib/types";

export interface VideoRef {
  uri: string;
  mimeType?: string;
}

export interface VideoReader {
  durationSeconds(video: VideoRef, signal: AbortSignal, onWait?: (waiting: boolean) => void): Promise<number>;
  /**
   * 두 번의 읽기는 서로의 결과를 받지 않는다.
   * onModel은 요청을 보내는 모델을 알려 준다. 대체 모델로 넘어가면 한 번 더 불린다.
   * onWait는 분당 한도 때문에 기다리기 시작할 때 true, 끝날 때 false로 불린다.
   */
  read(
    video: VideoRef,
    pass: 1 | 2,
    signal: AbortSignal,
    onModel?: (model: string) => void,
    onWait?: (waiting: boolean) => void,
  ): Promise<Reading>;
  align(
    first: Reading,
    second: Reading,
    signal: AbortSignal,
    onModel?: (model: string) => void,
    onWait?: (waiting: boolean) => void,
  ): Promise<Alignment>;
}

export type ReadErrorKind = "unavailable" | "daily_quota" | "quota" | "temporary" | "config" | "invalid";

export class ReadError extends Error {
  constructor(
    readonly kind: ReadErrorKind,
    detail = "",
    /** 서버가 과부하(503)라서 거절한 것인지. 하루 한도와 함께 대체 모델로 넘어가는 이유가 된다. */
    readonly overloaded = false,
    /** 분당 한도(오류에 "분당"이라고 적혀 온 것)라서 잠시 기다리면 풀리는 것인지 */
    readonly perMinute = false,
  ) {
    super(detail || kind);
    this.name = "ReadError";
  }
}
