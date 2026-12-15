"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function StartScreen({
  error,
  busy,
  onStart,
}: {
  error?: string;
  busy?: boolean;
  onStart: (link: string) => void;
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
                onChange={(event) => setLink(event.target.value)}
              />
              <FieldError>{error}</FieldError>
            </Field>
            <div>
              <Button type="submit" size="lg" disabled={busy}>
                변환 시작
              </Button>
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
