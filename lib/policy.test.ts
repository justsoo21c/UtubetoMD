// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const root = process.cwd();
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

/** 유튜브 영상·자막을 비공식 경로로 받는 도구 */
const FORBIDDEN = /yt-?dlp|youtube-dl|youtube-transcript|youtube-captions|youtubei|ytdl/i;

const sources = ["app", "lib", "components"]
  .flatMap((dir) =>
    readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" }).map((file) => path.join(dir, file)),
  )
  .filter((file) => /\.(ts|tsx|css)$/.test(file) && !/\.test\.tsx?$|fixtures\.ts$/.test(file));

describe("정책", () => {
  test("비공식 수집 도구가 의존성에 없다 (수용 기준 27)", () => {
    const { dependencies, devDependencies } = JSON.parse(read("package.json"));
    expect(Object.keys({ ...dependencies, ...devDependencies }).filter((name) => FORBIDDEN.test(name))).toEqual([]);
    expect(read("bun.lock").match(FORBIDDEN)).toBeNull();
    // 검사가 실제로 잡는지 확인
    expect("youtube-transcript-api").toMatch(FORBIDDEN);
    expect("yt-dlp-wrap").toMatch(FORBIDDEN);
  });

  test("앱 코드는 빌드나 서버에서 다른 곳에 접속하는 수단을 쓰지 않는다 (수용 기준 26)", () => {
    const offending = sources.filter((file) =>
      /next\/font\/google|fetch\(\s*["'`]https?:|from\s+["']node:(https?|net|dgram|tls)["']|fonts\.googleapis/.test(read(file)),
    );
    expect(offending).toEqual([]);
  });

  test("S_Info와 UtoMD 폴더의 경로가 코드에 없다 (수용 기준 25)", () => {
    expect(sources.filter((file) => /Dev[\\/]+(S_Info|UtoMD)/i.test(read(file)))).toEqual([]);
  });
});
