import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

import { getApp } from "@/lib/app";
import { refuseOutsideRequest } from "@/lib/guard";

/** 문서가 저장되는 폴더를 연다. 받는 값이 없으므로 다른 곳은 열 수 없다. */
export async function POST(request: Request) {
  const refused = refuseOutsideRequest(request);
  if (refused) return refused;
  const { outputDir } = getApp().storage;
  mkdirSync(outputDir, { recursive: true });
  const opener = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  spawn(opener, [outputDir], { detached: true, stdio: "ignore" })
    .on("error", () => {})
    .unref();
  return Response.json({ ok: true });
}
