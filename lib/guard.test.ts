// @vitest-environment node
import { describe, expect, test } from "vitest";

import { refuseOutsideRequest } from "@/lib/guard";

const request = (headers: { host: string; origin?: string }) => new Request("http://127.0.0.1:3000/api/jobs", { headers });

// 로컬 앱이라 로그인이 없다. 다른 웹사이트가 이 PC의 앱을 시켜 영상을 읽거나 폴더를 열지 못하게 막는다.
describe("이 PC의 화면에서 온 요청만 받는다", () => {
  test.each([
    { host: "127.0.0.1:3000" },
    { host: "localhost:3000", origin: "http://localhost:3000" },
    { host: "[::1]:3000" },
  ])("받는다: %o", (headers) => {
    expect(refuseOutsideRequest(request(headers))).toBeNull();
  });

  test.each([
    { host: "127.0.0.1:3000", origin: "https://evil.example" },
    { host: "evil.example:3000" },
    { host: "localhost.evil.example" },
    { host: "127.0.0.1:3000", origin: "null" },
  ])("거절한다: %o", (headers) => {
    expect(refuseOutsideRequest(request(headers))?.status).toBe(403);
  });
});
