// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { settings } from "@/app.config";
import { aligned, entry, pairing, reading, strategy } from "@/lib/fixtures";
import { createJobs, type Jobs } from "@/lib/jobs";
import { ReadError, type VideoReader } from "@/lib/reader";
import { createStorage, type Storage } from "@/lib/storage";

const LINK = "https://youtu.be/FTeWElC_TN4";
const ID = "FTeWElC_TN4";

const same = () => reading(strategy({ rules: { ranking: entry("14일") } }));
const different = () => reading(strategy({ rules: { ranking: entry("40일") } }));

function fakeReader(over: Partial<VideoReader> = {}) {
  return {
    durationSeconds: vi.fn(over.durationSeconds ?? (async () => 972)),
    read: vi.fn(over.read ?? (async () => same())),
    align: vi.fn(over.align ?? (async () => aligned(pairing()))),
  };
}

let root: string;
let storage: Storage;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "utube-"));
  storage = createStorage(root);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const make = (reader: VideoReader) => createJobs({ reader, storage, settings, now: () => new Date(2026, 11, 15, 10, 0) });
const documents = () => (existsSync(path.join(root, "output")) ? readdirSync(path.join(root, "output")).filter((f) => f.endsWith(".md")) : []);

async function run(jobs: Jobs, link = LINK) {
  expect(jobs.start(link)).toMatchObject({ ok: true });
  await jobs.settled(ID);
  return jobs.view(ID)!;
}

describe("읽기 전 거절", () => {
  test("영상 링크가 아니면 읽기를 시작하지 않는다 (수용 기준 1)", () => {
    const reader = fakeReader();
    expect(make(reader).start("https://www.youtube.com/playlist?list=1")).toMatchObject({ ok: false, reason: expect.stringMatching(/재생목록/) });
    expect(reader.durationSeconds).not.toHaveBeenCalled();
  });

  test("볼 수 없는 영상은 문서 없이 이유를 보여 준다 (수용 기준 2)", async () => {
    const reader = fakeReader({ durationSeconds: async () => Promise.reject(new ReadError("unavailable")) });
    const view = await run(make(reader));
    expect(view).toMatchObject({ phase: "error", error: { kind: "unavailable", message: expect.stringMatching(/비공개/) } });
    expect(reader.read).not.toHaveBeenCalled();
    expect(documents()).toEqual([]);
  });

  test("60분이 넘으면 읽기 전에 거절하고 기록한다", async () => {
    const reader = fakeReader({ durationSeconds: async () => 3720 });
    const view = await run(make(reader));
    expect(view).toMatchObject({ phase: "error", error: { kind: "too_long", message: expect.stringMatching(/62분.*60분/) } });
    expect(reader.read).not.toHaveBeenCalled();
    expect(storage.readLog()).toMatchObject([{ type: "rejected_too_long", videoId: ID, durationSeconds: 3720 }]);
  });
});

describe("길이와 시점의 여유", () => {
  test("길이는 가늠한 값이라 60분 영상이 조금 넘게 재어져도 읽는다", async () => {
    const reader = fakeReader({ durationSeconds: async () => 3635 });
    expect(await run(make(reader))).not.toMatchObject({ error: { kind: "too_long" } });
    expect(reader.read).toHaveBeenCalled();
  });

  test("영상 밖 시점이 온 읽기는 보관하지 않아, 다시 시작하면 그 읽기를 새로 한다", async () => {
    const outside = () => reading(strategy({ rules: { ranking: entry("14일", "59:00") } }));
    const reader = fakeReader({ read: async (_video, pass) => (pass === 2 ? outside() : same()) });
    const view = await run(make(reader));
    expect(view).toMatchObject({ phase: "error", error: { kind: "invalid" }, keptFirst: true });
    expect(storage.loadState(ID)).not.toHaveProperty("reading2");
  });
});

describe("읽기", () => {
  test("전략이 없으면 문서를 만들지 않는다 (수용 기준 3)", async () => {
    const reader = fakeReader({ read: async () => reading(), align: async () => aligned() });
    expect(await run(make(reader))).toMatchObject({ phase: "no_strategy" });
    expect(reader.read).toHaveBeenCalledTimes(2);
    expect(documents()).toEqual([]);
    expect(storage.loadState(ID)).toBeNull();
  });

  test("1차, 2차, 비교를 거쳐 확인 화면이 된다 (수용 기준 4·8)", async () => {
    const phases: string[] = [];
    const note = () => phases.push(jobs.view(ID)!.phase);
    const reader = fakeReader({
      read: async (_video, pass) => (note(), pass === 1 ? same() : different()),
      align: async () => (note(), aligned(pairing())),
    });
    const jobs: Jobs = make(reader);
    const view = await run(jobs);
    expect(phases).toEqual(["reading1", "reading2", "comparing"]);
    expect(view).toMatchObject({ phase: "review", title: "코인 돈 버는 법 3가지", review: { agreedCount: 0 } });
    expect(view.review!.items).toMatchObject([{ first: "14일", second: "40일" }]);
    expect(reader.read.mock.calls.map(([video, pass]) => [video.uri, pass])).toEqual([
      ["https://www.youtube.com/watch?v=FTeWElC_TN4", 1],
      ["https://www.youtube.com/watch?v=FTeWElC_TN4", 2],
    ]);
  });

  test("중지하면 읽기를 멈추고 문서도 보관한 결과도 남기지 않는다 (수용 기준 6)", async () => {
    let aborted = false;
    const reader = fakeReader({
      read: (_video, pass, signal) =>
        pass === 1
          ? Promise.resolve(same())
          : new Promise((_resolve, reject) => signal.addEventListener("abort", () => ((aborted = true), reject(new Error("aborted"))))),
    });
    const jobs = make(reader);
    jobs.start(LINK);
    await vi.waitFor(() => expect(jobs.view(ID)?.phase).toBe("reading2"));
    jobs.stop(ID);
    expect(jobs.view(ID)?.phase).toBe("stopped");
    await jobs.settled(ID);
    expect(aborted).toBe(true);
    expect(storage.loadState(ID)).toBeNull();
    expect(documents()).toEqual([]);
  });

  test("중지를 무시하고 늦게 온 결과도 저장하지 않는다", async () => {
    let release!: () => void;
    const reader = fakeReader({ read: () => new Promise((resolve) => (release = () => resolve(same()))) });
    const jobs = make(reader);
    jobs.start(LINK);
    await vi.waitFor(() => expect(reader.read).toHaveBeenCalled());
    jobs.stop(ID);
    release();
    await jobs.settled(ID);
    expect(jobs.view(ID)?.phase).toBe("stopped");
    expect(storage.loadState(ID)).toBeNull();
  });

  test("2차 전에 한도에 걸리면 1차를 보관하고, 다시 시작하면 2차부터 읽는다 (수용 기준 7)", async () => {
    let fail = true;
    const reader = fakeReader({
      read: async (_video, pass) => {
        if (pass === 2 && fail) throw new ReadError("daily_quota");
        return same();
      },
    });
    const view = await run(make(reader));
    expect(view).toMatchObject({ phase: "error", keptFirst: true, error: { kind: "daily_quota", message: expect.stringMatching(/무료 분량/) } });

    fail = false;
    reader.read.mockClear();
    // 앱을 껐다 켠 상황
    const resumed = await run(make(reader));
    expect(reader.read.mock.calls.map(([, pass]) => pass)).toEqual([2]);
    expect(resumed.phase).toBe("review");
  });

  test("이어 하는 동안에도 보관한 영상 제목을 보여 준다", async () => {
    let fail = true;
    const reader = fakeReader({
      read: async (_video, pass) => {
        if (pass === 2 && fail) throw new ReadError("temporary");
        return same();
      },
    });
    await run(make(reader));

    fail = false;
    reader.read.mockImplementation(() => new Promise(() => {}));
    const jobs = make(reader);
    jobs.start(LINK);
    await vi.waitFor(() => expect(jobs.view(ID)?.phase).toBe("reading2"));
    expect(jobs.view(ID)?.title).toBe("코인 돈 버는 법 3가지");
  });

  test("1차에서 멈추면 보관한 것이 없다고 알린다", async () => {
    const reader = fakeReader({ read: async () => Promise.reject(new ReadError("temporary")) });
    expect(await run(make(reader))).toMatchObject({ phase: "error", keptFirst: false });
  });

  test("다른 영상을 읽는 중이면 새로 시작하지 않고, 같은 영상은 진행 중인 것을 보여 준다", () => {
    const reader = fakeReader({ durationSeconds: () => new Promise(() => {}) });
    const jobs = make(reader);
    jobs.start(LINK);
    expect(jobs.start("https://youtu.be/dQw4w9WgXcQ")).toMatchObject({ ok: false, reason: expect.stringMatching(/읽는 중/) });
    expect(jobs.start(LINK)).toMatchObject({ ok: true });
    expect(reader.durationSeconds).toHaveBeenCalledTimes(1);
  });
});

describe("문서 만들기", () => {
  const review = () => fakeReader({ read: async (_video, pass) => (pass === 1 ? same() : different()) });

  test("고르지 않은 곳이 있으면 저장하지 않는다 (수용 기준 12)", async () => {
    const jobs = make(review());
    await run(jobs);
    expect(() => jobs.finalize(ID, {})).toThrow(/1곳/);
    expect(documents()).toEqual([]);
  });

  test("영상 ID가 들어간 이름으로 output에 저장하고 요청문과 저장 기록을 남긴다 (수용 기준 22·24)", async () => {
    const jobs = make(review());
    await run(jobs);
    const view = jobs.finalize(ID, { i1: { choice: "first" } });
    const [file] = documents();
    expect(file).toBe("FTeWElC_TN4_코인-돈-버는-법-3가지.md");
    expect(view).toMatchObject({ phase: "done", document: { path: path.join(root, "output", file) } });
    expect(view.document!.request).toContain(view.document!.path);
    expect(readFileSync(view.document!.path, "utf8")).toBe(view.document!.markdown);
    expect(view.document!.markdown).toContain("converted: 2026-12-15");
    expect(storage.readLog()).toMatchObject([{ type: "saved", videoId: ID, file, hash: expect.stringMatching(/^[0-9a-f]{64}$/) }]);
    expect(storage.loadState(ID)).toBeNull();
  });

  test("두 번 눌러도 한 번만 저장한다", async () => {
    const jobs = make(review());
    await run(jobs);
    jobs.finalize(ID, { i1: { choice: "first" } });
    expect(jobs.finalize(ID, { i1: { choice: "first" } }).phase).toBe("done");
    expect(storage.readLog()).toHaveLength(1);
  });

  test("같은 영상을 다시 변환하면 같은 파일을 새 문서로 바꾼다", async () => {
    const jobs = make(fakeReader());
    await run(jobs);
    jobs.finalize(ID, {});
    const renamed = fakeReader({ read: async () => ({ ...same(), title: "제목이 달라졌다" }) });
    const again = make(renamed);
    await run(again);
    again.finalize(ID, {});
    expect(documents()).toEqual(["FTeWElC_TN4_코인-돈-버는-법-3가지.md"]);
    expect(readFileSync(path.join(root, "output", documents()[0]), "utf8")).toContain("# 제목이 달라졌다");
  });

  test("확인 중에 앱을 다시 켜도 다시 읽지 않고 확인 화면으로 간다", async () => {
    await run(make(review()));
    const reader = review();
    const jobs = make(reader);
    expect(jobs.view(ID)).toMatchObject({ phase: "review" });
    expect((await run(jobs)).phase).toBe("review");
    expect(reader.read).not.toHaveBeenCalled();
  });

  test("영상 시점이 잘못된 값이 있으면 저장하지 않는다 (수용 기준 15)", async () => {
    const jobs = make(fakeReader({ read: async () => reading(strategy({ rules: { ranking: entry("14일", "") } })) }));
    expect(await run(jobs)).toMatchObject({ phase: "error", error: { message: expect.stringMatching(/영상 시점/) } });
    expect(() => jobs.finalize(ID, {})).toThrow();
    expect(documents()).toEqual([]);
  });
});

describe("분당 한도를 기다리는 동안 (수용 기준 35)", () => {
  test("기다리는 사실이 보이고, 기다림이 끝나면 사라진다", async () => {
    const seen: (boolean | undefined)[] = [];
    const jobsRef: { current?: Jobs } = {};
    const reader = fakeReader({
      read: async (_video, pass, _signal, _onModel, onWait) => {
        if (pass === 1) {
          onWait?.(true);
          seen.push(jobsRef.current!.view(ID)?.waiting);
          onWait?.(false);
          seen.push(jobsRef.current!.view(ID)?.waiting);
        }
        return pass === 1 ? same() : different();
      },
    });
    jobsRef.current = make(reader);
    const view = await run(jobsRef.current);
    expect(seen).toEqual([true, false]);
    expect(view.waiting).toBeFalsy();
  });

  test("기다리다 멈추면 기다리는 중 표시가 남지 않는다", async () => {
    const reader = fakeReader({
      read: async (_video, _pass, _signal, _onModel, onWait) => {
        onWait?.(true);
        throw new ReadError("quota", "분당 한도");
      },
    });
    const view = await run(make(reader));
    expect(view).toMatchObject({ phase: "error", error: { kind: "quota" } });
    expect(view.waiting).toBeFalsy();
  });
});

describe("어느 모델이 읽었는지 (수용 기준 20·30·31)", () => {
  const primary = settings.firstReadModel;
  const fallback = settings.fallbackModel;

  /** 2차 읽기만 기본 모델이 막혀 대체 모델로 넘어가는 읽기 서비스 */
  const modelled = (secondFallsBack: boolean, during?: (view: ReturnType<Jobs["view"]>) => void) => {
    const jobsRef: { current?: Jobs } = {};
    const reader = fakeReader({
      read: async (_video, pass, _signal, onModel) => {
        onModel?.(primary);
        if (pass === 2 && secondFallsBack) {
          onModel?.(fallback);
          during?.(jobsRef.current!.view(ID));
        }
        return pass === 1 ? same() : different();
      },
      align: async (_first, _second, _signal, onModel) => {
        onModel?.(settings.compareModel);
        return aligned(pairing());
      },
    });
    return { reader, jobsRef };
  };

  test("단계마다 실제로 쓴 모델과, 대체 모델로 넘어간 단계를 기록한다", async () => {
    const { reader, jobsRef } = modelled(true);
    const jobs = (jobsRef.current = make(reader));
    expect(await run(jobs)).toMatchObject({
      models: { reading1: primary, reading2: fallback, comparing: settings.compareModel },
      fellBack: ["reading2"],
    });
  });

  test("대체 모델이 필요 없었으면 넘어간 단계가 없다", async () => {
    const { reader, jobsRef } = modelled(false);
    const jobs = (jobsRef.current = make(reader));
    expect(await run(jobs)).toMatchObject({ fellBack: [] });
  });

  test("읽는 도중에도 넘어갔다는 사실이 보인다 (수용 기준 31)", async () => {
    let seen: unknown;
    const { reader, jobsRef } = modelled(true, (view) => (seen = { phase: view?.phase, fellBack: view?.fellBack }));
    const jobs = (jobsRef.current = make(reader));
    await run(jobs);
    expect(seen).toEqual({ phase: "reading2", fellBack: ["reading2"] });
  });

  test("문서 머리에 단계마다 쓴 모델을 적고 넘어간 단계는 그렇다고 적는다 (수용 기준 20)", async () => {
    const { reader, jobsRef } = modelled(true);
    const jobs = (jobsRef.current = make(reader));
    await run(jobs);
    const { markdown } = jobs.finalize(ID, { i1: { choice: "first" } }).document!;
    expect(markdown).toContain(
      `models: "1차 읽기 ${primary}, 2차 읽기 ${fallback} (대체 모델), 비교 ${settings.compareModel}"`,
    );
  });

  test("대체 모델이 읽은 문서에는 경고를 쓰고, 아니면 쓰지 않는다 (수용 기준 36)", async () => {
    const withFallback = modelled(true);
    const jobs = (withFallback.jobsRef.current = make(withFallback.reader));
    await run(jobs);
    expect(jobs.finalize(ID, { i1: { choice: "first" } }).document!.markdown).toContain("> ⚠ 대체 모델로 처리한 단계: 2차 읽기");

    rmSync(path.join(root, "output"), { recursive: true, force: true });
    const plain = modelled(false);
    const again = (plain.jobsRef.current = make(plain.reader));
    await run(again);
    expect(again.finalize(ID, { i1: { choice: "first" } }).document!.markdown).not.toContain("> ⚠");
  });

  test("2차 읽기에서 멈췄다 이어 해도 1차 읽기의 모델이 문서에 남는다", async () => {
    let attempt = 0;
    const flaky = fakeReader({
      read: async (_video, pass, _signal, onModel) => {
        attempt += 1;
        if (pass === 1) {
          onModel?.(primary);
          onModel?.(fallback);
          return same();
        }
        onModel?.(primary);
        if (attempt === 2) throw new ReadError("temporary", "과부하");
        return different();
      },
      align: async (_first, _second, _signal, onModel) => {
        onModel?.(settings.compareModel);
        return aligned(pairing());
      },
    });
    expect(await run(make(flaky))).toMatchObject({ phase: "error", keptFirst: true });

    const resumed = make(flaky);
    expect(await run(resumed)).toMatchObject({ phase: "review", fellBack: ["reading1"] });
    const { markdown } = resumed.finalize(ID, { i1: { choice: "first" } }).document!;
    expect(markdown).toContain(`models: "1차 읽기 ${fallback} (대체 모델), 2차 읽기 ${primary}, 비교 ${settings.compareModel}"`);
  });

  test("멈춘 뒤 설정의 기본 모델을 바꿔도 이미 기록한 표시는 그대로다", async () => {
    let attempt = 0;
    const flaky = fakeReader({
      read: async (_video, pass, _signal, onModel) => {
        attempt += 1;
        onModel?.(primary);
        if (pass === 1) return same();
        if (attempt === 2) throw new ReadError("temporary", "과부하");
        return different();
      },
      align: async (_first, _second, _signal, onModel) => {
        onModel?.(settings.compareModel);
        return aligned(pairing());
      },
    });
    await run(make(flaky));
    const changed = createJobs({
      reader: flaky,
      storage,
      settings: { ...settings, firstReadModel: "gemini-4-neon" },
      now: () => new Date(2026, 11, 15, 10, 0),
    });
    expect(await run(changed)).toMatchObject({ phase: "review", fellBack: [] });
    const { markdown } = changed.finalize(ID, { i1: { choice: "first" } }).document!;
    expect(markdown).not.toContain("대체 모델");
  });

  test("확인 중에 앱을 다시 켜도 넘어간 단계가 남아 있다", async () => {
    const { reader, jobsRef } = modelled(true);
    jobsRef.current = make(reader);
    await run(jobsRef.current);
    expect(make(fakeReader()).view(ID)).toMatchObject({ phase: "review", fellBack: ["reading2"] });
  });
});
