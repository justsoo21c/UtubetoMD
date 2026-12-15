// @vitest-environment node
import { describe, expect, test } from "vitest";

import { isVideoId, parseYouTubeLink } from "@/lib/youtube-url";

describe("유튜브 링크 검사 (수용 기준 1)", () => {
  test.each([
    "https://www.youtube.com/watch?v=FTeWElC_TN4",
    "youtube.com/watch?v=FTeWElC_TN4&t=30s",
    "https://m.youtube.com/watch?app=desktop&v=FTeWElC_TN4",
    "https://youtu.be/FTeWElC_TN4?si=abcdef",
    "https://www.youtube.com/shorts/FTeWElC_TN4",
    "https://www.youtube.com/live/FTeWElC_TN4?feature=share",
    "  https://youtu.be/FTeWElC_TN4  ",
    "https://www.youtube.com/watch?v=FTeWElC_TN4&list=PL123",
  ])("영상 링크를 받는다: %s", (link) => {
    expect(parseYouTubeLink(link)).toEqual({ ok: true, videoId: "FTeWElC_TN4" });
  });

  test.each([
    ["https://www.youtube.com/playlist?list=PL8x1k", /재생목록/],
    ["https://www.youtube.com/@channelname", /채널/],
    ["https://www.youtube.com/channel/UC123456789", /채널/],
    ["https://vimeo.com/123456", /유튜브/],
    ["https://youtube.com.evil.example/watch?v=FTeWElC_TN4", /유튜브/],
    ["https://www.youtube.com/watch?v=short", /영상 링크/],
    ["https://www.youtube.com/", /영상 링크/],
    ["그냥 글", /유튜브/],
    ["", /링크를 넣/],
  ])("영상 링크가 아니면 이유와 함께 거절한다: %s", (link, reason) => {
    const parsed = parseYouTubeLink(link);
    expect(parsed.ok).toBe(false);
    expect(parsed.ok ? "" : parsed.reason).toMatch(reason);
  });

  test("영상 ID는 11자의 정해진 글자만 인정한다", () => {
    expect(isVideoId("FTeWElC_TN4")).toBe(true);
    expect(isVideoId("../../secret")).toBe(false);
    expect(isVideoId("FTeWElC_TN4x")).toBe(false);
  });
});
