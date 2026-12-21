"use client";

import { CheckIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { ErrorKind, JobView, Phase } from "@/lib/jobs";
import { cn } from "@/lib/utils";

const STEPS = ["1차 읽기: 말과 화면(표·발표 자료·수식)", "2차 읽기: 1차와 따로 다시 읽기", "두 결과 비교: 숫자·수식·조건"];
const STEP_IDS = ["reading1", "reading2", "comparing"] as const;
const STEP_OF: Partial<Record<Phase, number>> = { reading1: 0, reading2: 1, comparing: 2 };
const PROGRESS: Partial<Record<Phase, number>> = { checking: 4, reading1: 15, reading2: 55, comparing: 90 };

const ERROR_TITLES: Record<ErrorKind, string> = {
  unavailable: "읽을 수 없는 영상입니다",
  too_long: "영상이 너무 깁니다",
  daily_quota: "오늘 무료 분량을 다 썼습니다",
  quota: "사용 한도에 걸렸습니다",
  temporary: "읽기를 마치지 못했습니다",
  config: "설정을 확인해 주세요",
  invalid: "읽기 결과를 받지 못했습니다",
};

function errorText(job: JobView) {
  const { kind, message } = job.error!;
  if (!job.keptFirst) return message;
  const again = kind === "daily_quota" ? "내일 같은 링크로" : "같은 링크로";
  return job.failedAt === "comparing"
    ? `${message} 두 번 읽은 결과는 보관했고, ${again} 다시 시작하면 비교부터 이어서 합니다.`
    : `2차 읽기를 마치지 못했습니다. 1차 결과는 보관했고, ${again} 다시 시작하면 2차 읽기부터 이어서 합니다.`;
}

const took = (ms: number | null) => {
  if (ms === null) return "완료";
  const total = Math.round(ms / 1000);
  return `완료 · ${Math.floor(total / 60)}분 ${total % 60}초`;
};

export function ReadingScreen({ job, onStop, onHome }: { job: JobView; onStop: () => void; onHome: () => void }) {
  const ended = job.phase === "error" || job.phase === "no_strategy";
  const current = job.phase === "no_strategy" ? 3 : (STEP_OF[(job.phase === "error" ? job.failedAt : job.phase)!] ?? -1);
  const meta = [job.durationSeconds && `약 ${Math.max(1, Math.round(job.durationSeconds / 60))}분`, job.channel]
    .filter(Boolean)
    .join(" · ");

  return (
    <Card className="max-w-xl">
      <CardHeader>
        {(meta || !ended) && <CardDescription>{meta || "영상을 확인하고 있습니다"}</CardDescription>}
        <h1 className="text-lg font-semibold break-all">{job.title || `https://youtu.be/${job.videoId}`}</h1>
      </CardHeader>
      <CardContent>
        {!ended && <Progress aria-label="읽기 진행" value={PROGRESS[job.phase] ?? 0} />}
        <ol className="flex flex-col gap-3 text-sm">
          {STEPS.map((label, index) => {
            const done = index < current;
            const now = index === current;
            return (
              <li key={label} className="flex items-start gap-3">
                <span
                  aria-hidden
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2",
                    done && "border-primary bg-primary text-primary-foreground",
                    now && "border-primary",
                  )}
                >
                  {done && <CheckIcon className="size-3" />}
                </span>
                <span className="flex-1">
                  {label}
                  {job.fellBack?.includes(STEP_IDS[index]) && (
                    <span className="block text-xs text-muted-foreground">기본 모델이 막혀 대체 모델 사용</span>
                  )}
                  {job.waiting && now && !ended && (
                    <span className="block text-xs text-muted-foreground">분당 사용 한도에 걸려 잠시 기다리는 중</span>
                  )}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  {done ? took(job.passMs[index] ?? null) : now ? (ended ? "멈춤" : "진행 중") : "대기"}
                </span>
              </li>
            );
          })}
        </ol>
        {job.phase === "no_strategy" && (
          <Alert variant="destructive">
            <AlertTitle>전략을 찾지 못했습니다</AlertTitle>
            <AlertDescription>두 번 읽었지만 매매 규칙이 있는 투자 전략이 없어 문서를 만들지 않았습니다.</AlertDescription>
          </Alert>
        )}
        {job.phase === "error" && job.error && (
          <Alert variant="destructive">
            <AlertTitle>{ERROR_TITLES[job.error.kind]}</AlertTitle>
            <AlertDescription>{errorText(job)}</AlertDescription>
          </Alert>
        )}
        <div>
          <Button variant="outline" onClick={ended ? onHome : onStop}>
            {ended ? "처음으로" : "중지"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
