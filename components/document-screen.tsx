"use client";

import { useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { TriangleAlertIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fallbackWarning } from "@/lib/document";
import type { JobView } from "@/lib/jobs";

const PROSE = [
  "[&_h1]:text-xl [&_h1]:font-semibold",
  "[&_h2]:mt-3 [&_h2]:border-b [&_h2]:pb-1 [&_h2]:text-base [&_h2]:font-semibold",
  "[&_h3]:mt-1 [&_h3]:font-semibold",
  "[&_table]:block [&_table]:w-full [&_table]:overflow-x-auto [&_table]:border-collapse [&_table]:text-[13px]",
  "[&_th]:border [&_th]:bg-muted [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left",
  "[&_td]:border [&_td]:px-2 [&_td]:py-1.5 [&_td]:align-top",
  "[&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:text-xs",
  "[&_ul]:list-disc [&_ul]:pl-5",
].join(" ");

/** 복사하면 잠깐 "복사됨"으로 바뀌는 버튼 */
function CopyButton({
  text,
  children,
  onCopied,
  ...props
}: { text: string; onCopied?: () => void } & React.ComponentProps<typeof Button>) {
  const [label, setLabel] = useState<string | null>(null);
  return (
    <Button
      {...props}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setLabel("복사됨 ✓");
          onCopied?.();
        } catch {
          setLabel("복사 실패: 직접 선택해 복사해 주세요");
        }
        setTimeout(() => setLabel(null), 1500);
      }}
    >
      {label ?? children}
    </Button>
  );
}

/** 문서 화면 제목 아래 한 줄: 방금 만들었는지, 저장된 걸 열었는지, 예전 문서를 바꿨는지 알려 준다. */
function originLine(saved: NonNullable<JobView["document"]>): string | null {
  if (saved.origin === "opened") {
    return saved.converted
      ? `${saved.converted}에 변환한 문서를 다시 읽지 않고 열었습니다.`
      : "저장된 문서를 다시 읽지 않고 열었습니다.";
  }
  if (saved.origin === "replaced") {
    return saved.previousConverted
      ? `${saved.previousConverted}에 만든 예전 문서를 이 문서로 바꿨습니다.`
      : "예전 문서를 이 문서로 바꿨습니다.";
  }
  return null;
}

export function DocumentScreen({ job }: { job: JobView }) {
  const saved = job.document!;
  const { path, markdown, request, converted, counts } = saved;
  const body = markdown.replace(/^---\n[\s\S]*?\n---\n\n/, "");
  const origin = originLine(saved);
  const meta = [
    `원본 https://youtu.be/${job.videoId}`,
    job.channel,
    job.durationSeconds && `약 ${Math.max(1, Math.round(job.durationSeconds / 60))}분`,
    converted && `${converted} 변환`,
    counts && "두 번 읽기 비교",
    counts && `사장 확인 ${counts.ownerChecked}곳`,
  ]
    .filter(Boolean)
    .join(" · ");
  const post = (url: string) => fetch(url, { method: "POST" }).catch(() => {});
  const warning = fallbackWarning(job.models, job.fellBack);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {saved.origin === "opened" ? "저장된 문서입니다" : "문서가 저장됐습니다"}
        </h1>
        {origin && <p className="text-sm text-muted-foreground">{origin}</p>}
        {counts && (
          <p className="text-sm text-muted-foreground">
            확인 {counts.ownerChecked}곳 반영 · 모호 {counts.ambiguous}곳 · 영상에 없음 {counts.notInVideo}곳
          </p>
        )}
      </div>
      {warning && (
        <Alert>
          <TriangleAlertIcon />
          <AlertTitle>대체 모델이 읽은 결과입니다</AlertTitle>
          <AlertDescription>{warning}</AlertDescription>
        </Alert>
      )}
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,300px)]">
        <Tabs defaultValue="preview" className="flex min-w-0 flex-col gap-3">
          <TabsList>
            <TabsTrigger value="preview">미리보기</TabsTrigger>
            <TabsTrigger value="raw">MD 원문</TabsTrigger>
          </TabsList>
          <TabsContent value="preview">
            {/* 높이를 제한한 상자 안에서 표와 수식 칸이 눌려 사라지지 않게 shrink-0을 둔다. */}
            <article className={`flex max-h-[36rem] flex-col gap-3 overflow-auto rounded-lg border p-5 leading-relaxed [&>*]:shrink-0 ${PROSE}`}>
              <p className="text-xs break-words text-muted-foreground">{meta}</p>
              {/* "2020~26년"의 물결표 하나는 취소선이 아니다. */}
              <Markdown remarkPlugins={[[remarkGfm, { singleTilde: false }]]}>{body}</Markdown>
            </article>
          </TabsContent>
          <TabsContent value="raw">
            <pre className="max-h-[36rem] overflow-auto rounded-lg border bg-muted p-4 text-xs break-words whitespace-pre-wrap">
              {markdown}
            </pre>
          </TabsContent>
        </Tabs>
        <aside className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>저장 위치</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="rounded-lg bg-muted p-2 font-mono text-xs break-all">{path}</p>
              <div className="flex flex-wrap gap-2">
                <CopyButton variant="outline" size="sm" text={path}>
                  경로 복사
                </CopyButton>
                <Button variant="outline" size="sm" onClick={() => post("/api/open-folder")}>
                  폴더 열기
                </Button>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>S_Info에 보낼 요청</CardTitle>
              <CardDescription>S_Info의 Claude에 그대로 붙여 넣으세요.</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="rounded-lg bg-muted p-3 text-sm leading-relaxed break-words whitespace-pre-wrap">{request}</p>
              <CopyButton text={request} onCopied={() => post(`/api/jobs/${job.videoId}/copied`)}>
                요청 복사
              </CopyButton>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
