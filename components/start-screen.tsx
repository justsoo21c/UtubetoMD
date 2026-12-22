"use client";

import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { ExistingDocument } from "@/lib/jobs";

export function StartScreen({
  error,
  busy,
  existing,
  onStart,
  onEdit,
  onOpenExisting,
  onReconvert,
}: {
  error?: string;
  busy?: boolean;
  /** 이미 변환한 영상이면 읽기를 시작하지 않고 이 안내를 보인다. */
  existing?: ExistingDocument;
  onStart: (link: string) => void;
  /** 링크 칸을 고치거나 지웠을 때 (안내를 걷는 데 쓴다) */
  onEdit?: () => void;
  onOpenExisting?: (videoId: string) => void;
  onReconvert?: (link: string) => void;
}) {
  const [link, setLink] = useState("");
  return (
    <Card className="max-w-xl">
      <CardHeader>
        <h1 className="text-2xl font-semibold tracking-tight">전략 영상 링크를 넣으세요</h1>
        <CardDescription>영상을 두 번 따로 읽고 서로 다른 곳만 확인을 요청합니다. 공개 영상만 됩니다.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            onStart(link);
          }}
        >
          <FieldGroup>
            <Field data-invalid={error ? true : undefined}>
              <FieldLabel htmlFor="link">유튜브 링크</FieldLabel>
              <Input
                id="link"
                autoComplete="off"
                placeholder="https://youtu.be/…"
                value={link}
                aria-invalid={error ? true : undefined}
                onChange={(event) => {
                  setLink(event.target.value);
                  onEdit?.();
                }}
              />
              <FieldError>{error}</FieldError>
            </Field>
            {existing ? (
              <Alert>
                <AlertTitle>이미 변환한 영상입니다</AlertTitle>
                <AlertDescription className="flex flex-col gap-2.5 [&_p:not(:last-child)]:mb-0">
                  <p>{existing.converted ? `${existing.converted}에 변환했습니다.` : "이전에 변환했습니다."}</p>
                  <p className="rounded-lg bg-muted p-2 font-mono text-xs break-all">{existing.file}</p>
                  <p>다시 변환하면 지금 문서가 새 문서로 바뀝니다. 문서를 직접 고쳤다면 그 내용도 사라집니다.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" disabled={busy} onClick={() => onOpenExisting?.(existing.videoId)}>
                      기존 문서 보기
                    </Button>
                    <Button type="button" variant="outline" disabled={busy} onClick={() => onReconvert?.(link)}>
                      다시 변환
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            ) : (
              <div>
                <Button type="submit" size="lg" disabled={busy}>
                  변환 시작
                </Button>
              </div>
            )}
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
