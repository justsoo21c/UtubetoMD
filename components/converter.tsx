"use client";

import { useEffect, useState } from "react";

import { Brand } from "@/components/brand";
import { DocumentScreen } from "@/components/document-screen";
import { ReadingScreen } from "@/components/reading-screen";
import { ReviewScreen } from "@/components/review-screen";
import { StartScreen } from "@/components/start-screen";
import { Button } from "@/components/ui/button";
import { fallbackWarning } from "@/lib/document";
import type { ExistingDocument, JobView } from "@/lib/jobs";
import type { Decisions } from "@/lib/types";

const RUNNING = ["checking", "reading1", "reading2", "comparing"];
const UNREACHABLE = "앱 서버에 연결하지 못했습니다. 앱이 켜져 있는지 확인해 주세요.";

/** 새로 고침해도 하던 곳으로 돌아오도록 영상 ID를 주소에 남긴다. */
const remember = (videoId?: string) =>
  window.history.replaceState(null, "", videoId ? `?v=${videoId}` : window.location.pathname);

type CallResult = { job?: JobView; reason?: string; existing?: ExistingDocument; status: number };

async function call(url: string, init?: RequestInit): Promise<CallResult> {
  try {
    const response = await fetch(url, init);
    return { ...(await response.json()), status: response.status };
  } catch {
    return { reason: UNREACHABLE, status: 0 };
  }
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export function Converter() {
  const [job, setJob] = useState<JobView | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  /** 이미 변환한 영상이라 읽기를 멈추고 사장에게 물어보는 중이면 그 문서 정보 */
  const [existing, setExisting] = useState<ExistingDocument>();

  useEffect(() => {
    const videoId = new URLSearchParams(window.location.search).get("v");
    if (!videoId) return;
    void call(`/api/jobs/${encodeURIComponent(videoId)}`).then((result) => {
      if (result.job) setJob(result.job);
      else remember();
    });
  }, []);

  const running = job && RUNNING.includes(job.phase) ? job.videoId : null;
  useEffect(() => {
    if (!running) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const result = await call(`/api/jobs/${running}`);
      if (stopped) return;
      if (result.job) setJob(result.job);
      // 앱을 다시 켜 진행 중인 작업이 사라진 경우
      else if (result.status === 404) {
        setJob(null);
        setError("읽기가 중간에 끊겼습니다. 같은 링크로 다시 시작하면 보관한 곳부터 이어서 합니다.");
        return;
      }
      timer = setTimeout(poll, 1500);
    };
    timer = setTimeout(poll, 1000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [running]);

  const home = () => {
    setJob(null);
    setError(undefined);
    setExisting(undefined);
    remember();
  };

  async function start(link: string, reconvert?: boolean) {
    setBusy(true);
    setError(undefined);
    const result = await call("/api/jobs", post({ link, reconvert }));
    setBusy(false);
    if (result.existing) {
      setExisting(result.existing);
      return;
    }
    if (!result.job) return setError(result.reason ?? UNREACHABLE);
    setExisting(undefined);
    setJob(result.job);
    remember(result.job.videoId);
  }

  /** 이미 저장된 문서를 다시 읽지 않고 그대로 연다. */
  async function openExisting(videoId: string) {
    setBusy(true);
    setError(undefined);
    const result = await call(`/api/jobs/${encodeURIComponent(videoId)}/existing`, { method: "POST" });
    setBusy(false);
    if (!result.job) return setError(result.reason ?? UNREACHABLE);
    setExisting(undefined);
    setJob(result.job);
    remember(result.job.videoId);
  }

  async function stop() {
    await call(`/api/jobs/${job!.videoId}`, { method: "DELETE" });
    home();
  }

  async function makeDocument(decisions: Decisions) {
    setBusy(true);
    setError(undefined);
    const result = await call(`/api/jobs/${job!.videoId}/document`, post({ decisions }));
    setBusy(false);
    if (!result.job) return setError(result.reason ?? UNREACHABLE);
    setJob(result.job);
  }

  const screen = () => {
    if (!job || job.phase === "stopped") {
      return (
        <StartScreen
          error={error}
          busy={busy}
          existing={existing}
          onStart={(link) => start(link)}
          onEdit={() => setExisting(undefined)}
          onOpenExisting={openExisting}
          onReconvert={(link) => start(link, true)}
        />
      );
    }
    if (job.phase === "review") {
      return (
        <ReviewScreen
          key={job.videoId}
          videoId={job.videoId}
          items={job.review!.items}
          agreedCount={job.review!.agreedCount}
          busy={busy}
          error={error}
          warning={fallbackWarning(job.models, job.fellBack)}
          onSubmit={makeDocument}
        />
      );
    }
    if (job.phase === "done") return <DocumentScreen job={job} />;
    return <ReadingScreen job={job} onStop={stop} onHome={home} />;
  };

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6">
      <Brand>
        {(job?.phase === "done" || job?.phase === "review") && (
          <Button variant="outline" size="sm" onClick={home}>
            새 영상
          </Button>
        )}
      </Brand>
      {screen()}
    </main>
  );
}
