import type { Settings } from "@/app.config";
import { isTimeInVideo, renderDocument, requestText } from "@/lib/document";
import { ReadError, type ReadErrorKind, type VideoReader, type VideoRef } from "@/lib/reader";
import { buildDraft, resolveDraft } from "@/lib/review";
import type { JobState, Storage } from "@/lib/storage";
import type { Decisions, Reading, ReviewItem, Step, StepModels } from "@/lib/types";
import { parseYouTubeLink } from "@/lib/youtube-url";

export type Phase = "checking" | "reading1" | "reading2" | "comparing" | "review" | "no_strategy" | "error" | "stopped" | "done";

export type ErrorKind = ReadErrorKind | "too_long";

export interface JobView {
  videoId: string;
  phase: Phase;
  durationSeconds?: number;
  title?: string;
  channel?: string;
  /** 지금 단계를 시작한 때(ms) */
  phaseStartedAt: number;
  /** 1차, 2차 읽기에 걸린 시간 */
  passMs: (number | null)[];
  error?: { kind: ErrorKind; message: string };
  /** 1차 결과를 보관해 다음에 2차부터 이어 갈 수 있는지 */
  keptFirst: boolean;
  review?: { items: ReviewItem[]; agreedCount: number };
  /** 오류가 난 단계 */
  failedAt?: Phase;
  /** 단계마다 지금까지 요청을 보낸 모델. 대체 모델로 넘어가면 그 모델이 된다. */
  models?: StepModels;
  /** 기본 모델 대신 대체 모델이 처리한 단계 */
  fellBack?: Step[];
  /** 분당 사용 한도에 걸려 잠시 기다리는 중인지 */
  waiting?: boolean;
  document?: {
    path: string;
    markdown: string;
    request: string;
    converted: string;
    counts: { ownerChecked: number; ambiguous: number; notInVideo: number };
  };
}

export type StartResult = { ok: true; job: JobView } | { ok: false; reason: string };

export interface Jobs {
  start(link: string): StartResult;
  view(videoId: string): JobView | null;
  stop(videoId: string): void;
  finalize(videoId: string, decisions: Decisions): JobView;
  settled(videoId: string): Promise<void>;
}

const MESSAGES: Record<ReadErrorKind, string> = {
  unavailable: "비공개, 일부 공개, 삭제되었거나 재생할 수 없는 영상입니다. 공개 영상만 읽을 수 있습니다.",
  daily_quota: "오늘 무료 분량을 다 썼습니다.",
  quota: "Gemini의 사용 한도에 걸렸습니다. 몇 분 뒤 같은 링크로 다시 시작해 주세요.",
  temporary: "Gemini가 잠시 응답하지 않습니다. 잠시 뒤 같은 링크로 다시 시작해 주세요.",
  config: "Gemini API 키나 모델 설정을 확인해 주세요. (.env의 GEMINI_API_KEY, app.config.ts)",
  invalid: "읽기 결과를 받지 못했습니다. 같은 링크로 다시 시작해 주세요.",
};

const RUNNING: Phase[] = ["checking", "reading1", "reading2", "comparing"];

const STEPS: Step[] = ["reading1", "reading2", "comparing"];
const PRIMARY_MODEL = { reading1: "firstReadModel", reading2: "secondReadModel", comparing: "compareModel" } as const;

interface Job {
  view: JobView;
  controller: AbortController;
  done: Promise<void>;
}

/** 길이는 가늠한 값이라 최대 길이보다 조금 길게 재어져도 받는다. */
const LENGTH_SLACK = 1.03;

const entriesOf = (reading: Reading) =>
  reading.strategies.flatMap((s) => [...Object.values(s.rules), ...s.extras, ...s.formulas, ...s.claims]);

const videoRef = (videoId: string): VideoRef => ({ uri: `https://www.youtube.com/watch?v=${videoId}` });

export function createJobs(deps: { reader: VideoReader; storage: Storage; settings: Settings; now?: () => Date }): Jobs {
  const { reader, storage, settings, now = () => new Date() } = deps;
  const jobs = new Map<string, Job>();

  const showModels = (view: JobView, state: Pick<JobState, "models" | "fellBack">) => {
    view.models = { ...state.models };
    view.fellBack = [...(state.fellBack ?? [])];
  };

  const blank = (videoId: string, phase: Phase): JobView => ({
    videoId,
    phase,
    phaseStartedAt: now().getTime(),
    passMs: [null, null],
    keptFirst: false,
    models: {},
    fellBack: [],
  });

  function showReview(view: JobView, state: JobState) {
    const draft = state.draft!;
    Object.assign(view, {
      phase: "review",
      title: draft.title,
      channel: draft.channel,
      durationSeconds: state.durationSeconds,
      review: { items: draft.items, agreedCount: draft.agreedCount },
    });
    showModels(view, state);
  }

  async function run(job: Job) {
    const { view, controller } = job;
    const { signal } = controller;
    const { videoId } = view;
    const video = videoRef(videoId);
    const state: JobState = storage.loadState(videoId) ?? { videoId };

    const enter = (phase: Phase) => {
      view.waiting = false;
      view.phase = phase;
      view.phaseStartedAt = now().getTime();
    };
    // 요청을 보내는 모델을 단계마다 기록한다. 대체 모델로 넘어가면 한 번 더 불린다.
    // 넘어갔는지는 그때의 설정으로 정해 보관한다. 나중에 설정을 바꿔도 표시가 달라지지 않게 하려는 것이다.
    const modelFor = (step: Step) => (model: string) => {
      state.models = { ...state.models, [step]: model };
      const fell = model !== settings[PRIMARY_MODEL[step]];
      state.fellBack = STEPS.filter((item) => (item === step ? fell : (state.fellBack ?? []).includes(item)));
      showModels(view, state);
    };
    const waiting = (on: boolean) => {
      view.waiting = on;
    };
    // 중지한 뒤에 늦게 도착한 결과는 저장하지 않는다.
    const unlessStopped = async <T>(work: Promise<T>): Promise<T> => {
      const result = await work;
      signal.throwIfAborted();
      return result;
    };

    try {
      if (state.draft) return showReview(view, state);
      view.title = state.reading1?.title;
      showModels(view, state);

      const seconds = await unlessStopped(reader.durationSeconds(video, signal, waiting));
      view.durationSeconds = state.durationSeconds = seconds;
      if (seconds > settings.maxVideoMinutes * 60 * LENGTH_SLACK) {
        storage.appendLog({ type: "rejected_too_long", videoId, durationSeconds: seconds, at: now().toISOString() });
        view.error = {
          kind: "too_long",
          message: `영상이 약 ${Math.ceil(seconds / 60)}분입니다. ${settings.maxVideoMinutes}분까지만 읽습니다.`,
        };
        return enter("error");
      }

      for (const pass of [1, 2] as const) {
        const key = pass === 1 ? "reading1" : "reading2";
        if (state[key]) continue;
        enter(key);
        const started = now().getTime();
        const result = await unlessStopped(reader.read(video, pass, signal, modelFor(key), waiting));
        // 시점이 틀린 읽기를 보관하면 나중에 문서를 만들 수 없게 된다. 여기서 버려야 다시 읽는다.
        if (entriesOf(result).some((entry) => !isTimeInVideo(entry.time, seconds))) {
          throw new ReadError("invalid", "영상 시점이 잘못된 값이 있습니다");
        }
        state[key] = result;
        view.passMs[pass - 1] = now().getTime() - started;
        view.title ??= state[key].title;
        storage.saveState(state);
      }

      const [first, second] = [state.reading1!, state.reading2!];
      if (first.strategies.length === 0 && second.strategies.length === 0) {
        storage.clearState(videoId);
        return enter("no_strategy");
      }

      enter("comparing");
      const alignment = await unlessStopped(reader.align(first, second, signal, modelFor("comparing"), waiting));
      state.draft = buildDraft(first, second, alignment);
      storage.saveState(state);
      showReview(view, state);
    } catch (error) {
      if (signal.aborted) return;
      const failure = error instanceof ReadError ? error : new ReadError("temporary", String(error));
      // 화면에는 쉬운 말만 보이므로, 원인은 서버 기록에 남긴다.
      console.error(`읽기 실패(${view.phase}, ${failure.kind}):`, error instanceof ReadError ? failure.message : error);
      view.keptFirst = Boolean(state.reading1);
      const detail = failure.kind === "invalid" ? ` (${failure.message})` : "";
      view.failedAt = view.phase;
      view.error = { kind: failure.kind, message: MESSAGES[failure.kind] + detail };
      enter("error");
    }
  }

  function view(videoId: string): JobView | null {
    const job = jobs.get(videoId);
    if (job) return job.view;
    // 앱을 다시 켠 뒤에도 확인하던 곳은 이어서 볼 수 있다.
    const state = storage.loadState(videoId);
    if (!state?.draft) return null;
    const restored = blank(videoId, "review");
    showReview(restored, state);
    return restored;
  }

  return {
    view,

    start(link) {
      const parsed = parseYouTubeLink(link);
      if (!parsed.ok) return { ok: false, reason: parsed.reason };
      const { videoId } = parsed;

      const running = [...jobs.values()].find((job) => RUNNING.includes(job.view.phase));
      if (running) {
        return running.view.videoId === videoId
          ? { ok: true, job: running.view }
          : { ok: false, reason: "다른 영상을 읽는 중입니다. 끝나거나 중지한 뒤에 시작해 주세요." };
      }

      const job: Job = { view: blank(videoId, "checking"), controller: new AbortController(), done: Promise.resolve() };
      jobs.set(videoId, job);
      job.done = run(job);
      return { ok: true, job: job.view };
    },

    stop(videoId) {
      const job = jobs.get(videoId);
      if (!job || !RUNNING.includes(job.view.phase)) return;
      job.controller.abort();
      job.view.phase = "stopped";
      storage.clearState(videoId);
    },

    finalize(videoId, decisions) {
      const current = view(videoId);
      // 두 번 눌러도 한 번만 저장한다.
      if (current?.phase === "done") return current;
      const state = storage.loadState(videoId);
      if (!current || !state?.draft) throw new Error("만들 문서가 없습니다. 영상 링크부터 다시 시작해 주세요.");

      const resolved = resolveDraft(state.draft, decisions);
      const today = now();
      const converted = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
        .map((part) => String(part).padStart(2, "0"))
        .join("-");
      const markdown = renderDocument(resolved, {
        videoId,
        converted,
        durationSeconds: state.durationSeconds,
        models: state.models,
        fellBack: state.fellBack,
      });
      const saved = storage.saveDocument(videoId, resolved.title, markdown);
      storage.appendLog({ type: "saved", videoId, file: saved.file, hash: saved.hash, at: today.toISOString() });
      storage.clearState(videoId);

      const finished: JobView = {
        ...current,
        phase: "done",
        document: {
          path: saved.path,
          markdown,
          request: requestText(saved.path, resolved.strategies.length),
          converted,
          counts: resolved.counts,
        },
      };
      jobs.set(videoId, { view: finished, controller: new AbortController(), done: Promise.resolve() });
      return finished;
    },

    settled: (videoId) => jobs.get(videoId)?.done ?? Promise.resolve(),
  };
}
