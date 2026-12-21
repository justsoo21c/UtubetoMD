// 합성 영상 만들기: 슬라이드 그림(agent-browser) + 기계 음성(Windows SAPI) + ffmpeg.
// 먼저 이 폴더에서 `bun install`, 그다음 `bun make-videos.ts`. 있는 영상은 다시 만들지 않는다.
import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { CASES, type Slide } from "./cases";

const root = import.meta.dirname;
const media = path.join(root, "media");
const SESSION = "eval-slides";

// Windows의 agent-browser는 .cmd라서 셸을 거친다. 인자는 이 파일이 만든 경로와 고정 값뿐이다.
const browser = (command: string) => execSync(`agent-browser --session ${SESSION} ${command}`, { stdio: "pipe" });

const page = (slide: Slide) => `<!doctype html><meta charset="utf-8"><style>
body{margin:0;width:1280px;height:720px;box-sizing:border-box;padding:56px 72px;font-family:"Malgun Gothic",sans-serif;background:#fff;color:#111;font-size:28px;line-height:1.6}
h1{font-size:44px;margin:0 0 28px;border-bottom:3px solid #111;padding-bottom:12px}
table{border-collapse:collapse;margin-top:12px}th,td{border:1px solid #555;padding:4px 18px;text-align:left}th{background:#eee}
pre{font-family:Consolas,"Malgun Gothic",monospace;font-size:28px;background:#f3f3f3;padding:20px}
</style><h1>${slide.title}</h1>${slide.body}`;

function speak(text: string, wav: string) {
  const script = `Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice("Microsoft Heami Desktop")
$s.SetOutputToWaveFile($env:EVAL_WAV)
$s.Speak($env:EVAL_TEXT)
$s.Dispose()`;
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    env: { ...process.env, EVAL_WAV: wav, EVAL_TEXT: text },
    stdio: "pipe",
  });
}

const encode = (args: string[]) => execFileSync(ffmpeg.path, ["-y", "-loglevel", "error", ...args], { stdio: "pipe" });

mkdirSync(media, { recursive: true });
for (const testCase of CASES.filter((item) => item.slides.length > 0)) {
  const output = path.join(media, `${testCase.id}.mp4`);
  if (existsSync(output)) continue;
  const work = path.join(media, testCase.id);
  mkdirSync(work, { recursive: true });
  const parts = testCase.slides.map((slide, index) => {
    const base = path.join(work, `${index}`);
    writeFileSync(`${base}.html`, page(slide), "utf8");
    browser(`open "${pathToFileURL(`${base}.html`).href}"`);
    browser("set viewport 1280 720");
    browser(`screenshot "${base}.png"`);
    speak(slide.narration, `${base}.wav`);
    // 말이 끝난 뒤 2초를 더 보여 준다.
    encode([
      "-loop", "1", "-framerate", "5", "-i", `${base}.png`, "-i", `${base}.wav`,
      "-af", "aresample=44100,apad=pad_len=88200","-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "44100", "-shortest", `${base}.mp4`,
    ]);
    return `file '${base.replaceAll("\\", "/")}.mp4'`;
  });
  writeFileSync(path.join(work, "parts.txt"), parts.join("\n"), "utf8");
  encode(["-f", "concat", "-safe", "0", "-i", path.join(work, "parts.txt"), "-c", "copy", output]);
  rmSync(work, { recursive: true, force: true });
  console.log("만듦", testCase.id);
}
browser("close");
