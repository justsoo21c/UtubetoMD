// 영상 읽기 서비스와 앱 사이의 약속. 실제 구현은 gemini.ts에 있다.
import type { Alignment, Reading } from "@/lib/types";

export interface VideoRef {
  uri: string;
  mimeType?: string;
}

export interface VideoReader {
  durationSeconds(video: VideoRef, signal: AbortSignal): Promise<number>;
  /** 두 번의 읽기는 서로의 결과를 받지 않는다. */
  read(video: VideoRef, pass: 1 | 2, signal: AbortSignal): Promise<Reading>;
  align(first: Reading, second: Reading, signal: AbortSignal): Promise<Alignment>;
}

export type ReadErrorKind = "unavailable" | "daily_quota" | "quota" | "temporary" | "config" | "invalid";

export class ReadError extends Error {
  constructor(
    readonly kind: ReadErrorKind,
    detail = "",
  ) {
    super(detail || kind);
    this.name = "ReadError";
  }
}
