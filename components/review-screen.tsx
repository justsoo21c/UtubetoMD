"use client";

import { useState } from "react";
import { PlayIcon, TriangleAlertIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { NOT_IN_VIDEO, SOURCE_LABEL, type Decision, type Decisions, type ReviewItem } from "@/lib/types";

/** 화면에서 고른 상태. choice는 라디오 값, custom은 직접 적은 값 */
interface Picked {
  choice: string;
  custom: string;
}

function toDecision({ choice, custom }: Picked): Decision | null {
  if (choice === "first" || choice === "second" || choice === "ambiguous") return { choice };
  if (choice === "custom") return custom.trim() ? { choice, value: custom.trim() } : null;
  if (choice.startsWith("interpretation:")) return { choice: "interpretation", index: Number(choice.split(":")[1]) };
  return null;
}

const seconds = (time: string) => time.split(":").reduce((total, part) => total * 60 + Number(part), 0);

function options(item: ReviewItem): [string, string][] {
  const reads: [string, string][] =
    item.reason === "ambiguous"
      ? item.interpretations.map((text, index) => [`interpretation:${index}`, text])
      : [
          ["first", `1차 값: ${item.first ?? NOT_IN_VIDEO}`],
          ["second", `2차 값: ${item.second ?? NOT_IN_VIDEO}`],
        ];
  return [...reads, ["custom", "직접 고치기"], ["ambiguous", "모호한 채로 남기기"]];
}

function ItemCard({
  item,
  picked,
  onPick,
  onSeek,
}: {
  item: ReviewItem;
  picked: Picked;
  onPick: (next: Picked) => void;
  onSeek: (time: string) => void;
}) {
  const decided = toDecision(picked) !== null;
  return (
    <Card className={decided ? "bg-muted" : undefined}>
      <CardContent>
        <FieldSet className="flex min-w-0 flex-col gap-3">
          <FieldLegend>
            {item.strategyName} — {item.label}
          </FieldLegend>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Badge variant="destructive">{item.reason === "mismatch" ? "두 번 읽기가 다름" : "영상이 모호함"}</Badge>
              <Badge variant="secondary">{SOURCE_LABEL[item.source]}</Badge>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => onSeek(item.time)}>
              <PlayIcon data-icon="inline-start" />
              {item.time}
            </Button>
          </div>
          {item.first !== item.second && (
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              {[item.first, item.second].map((value, index) => (
                <div key={index} className="min-w-0 rounded-lg border border-dashed p-2">
                  <dt className="text-xs text-muted-foreground">{index + 1}차 읽기</dt>
                  <dd className="break-words">{value ?? NOT_IN_VIDEO}</dd>
                  {index === 1 && item.secondTime && (
                    <Button type="button" variant="outline" size="sm" onClick={() => onSeek(item.secondTime!)}>
                      <PlayIcon data-icon="inline-start" />
                      {item.secondTime}
                    </Button>
                  )}
                </div>
              ))}
            </dl>
          )}
          {item.first !== null && item.first === item.second && <p className="text-sm break-words">읽은 값: {item.first}</p>}
          {item.quote && (
            <blockquote className="border-l-2 pl-3 text-sm whitespace-pre-line text-muted-foreground">
              “{item.quote}”
            </blockquote>
          )}
          {item.why && <p className="text-sm text-muted-foreground">{item.why}</p>}
          <RadioGroup value={picked.choice} onValueChange={(choice) => onPick({ ...picked, choice: String(choice) })}>
            {options(item).map(([value, label]) => {
              const id = `${item.id}-${value}`;
              return (
                <Field key={value} orientation="horizontal">
                  <RadioGroupItem id={id} value={value} aria-labelledby={`${id}-label`} />
                  <FieldLabel id={`${id}-label`} htmlFor={id} className="font-normal">
                    {label}
                  </FieldLabel>
                  {value === "custom" && (
                    <Input
                      aria-label="고친 값"
                      className="max-w-60"
                      maxLength={300}
                      placeholder="영상의 값을 적어 주세요"
                      value={picked.custom}
                      onFocus={() => onPick({ ...picked, choice: "custom" })}
                      onChange={(event) => onPick({ choice: "custom", custom: event.target.value })}
                    />
                  )}
                </Field>
              );
            })}
          </RadioGroup>
        </FieldSet>
      </CardContent>
    </Card>
  );
}

export function ReviewScreen({
  videoId,
  items,
  agreedCount,
  busy,
  error,
  warning,
  onSubmit,
}: {
  videoId: string;
  items: ReviewItem[];
  agreedCount: number;
  busy?: boolean;
  error?: string;
  /** 대체 모델이 읽었을 때의 경고 */
  warning?: string | null;
  onSubmit: (decisions: Decisions) => void;
}) {
  const [picks, setPicks] = useState<Record<string, Picked>>({});
  const [player, setPlayer] = useState({ time: items[0]?.time ?? "00:00", clicks: 0 });

  const decisions: Decisions = Object.fromEntries(
    items.flatMap((item) => {
      const decision = picks[item.id] && toDecision(picks[item.id]);
      return decision ? [[item.id, decision]] : [];
    }),
  );
  const left = items.length - Object.keys(decisions).length;
  const failure = error && (
    <Alert variant="destructive">
      <AlertTitle>문서를 만들지 못했습니다</AlertTitle>
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );

  const caution = warning && (
    <Alert>
      <TriangleAlertIcon />
      <AlertTitle>대체 모델이 읽은 결과입니다</AlertTitle>
      <AlertDescription>{warning}</AlertDescription>
    </Alert>
  );

  if (items.length === 0) {
    return (
      <div className="flex max-w-xl flex-col gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">확인할 곳 0곳</h1>
        {caution}
        <Alert>
          <AlertTitle>두 번 읽은 결과가 모두 같았습니다</AlertTitle>
          <AlertDescription>
            값 {agreedCount}곳이 일치했고 영상이 모호하게 말한 곳도 없었습니다. 값마다 영상 시점이 붙어 있으니 문서에서
            언제든 대조할 수 있습니다.
          </AlertDescription>
        </Alert>
        {failure}
        <div>
          <Button size="lg" disabled={busy} onClick={() => onSubmit({})}>
            문서 보기
          </Button>
        </div>
      </div>
    );
  }

  const start = seconds(player.time);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">확인할 곳 {left}곳</h1>
        <p className="text-sm text-muted-foreground">
          두 번 읽은 결과가 다르거나 영상이 모호하게 말한 곳입니다. 시점을 눌러 영상을 보고 골라 주세요. 나머지 값{" "}
          {agreedCount}곳은 두 번 모두 같았습니다.
        </p>
      </div>
      {caution}
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-2 md:sticky md:top-4">
          <iframe
            key={player.clicks}
            title="유튜브 플레이어"
            className="aspect-video w-full rounded-lg border bg-muted"
            src={`https://www.youtube.com/embed/${videoId}?start=${start}${player.clicks ? "&autoplay=1" : ""}&rel=0`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
          />
          <p className="text-xs text-muted-foreground">유튜브 공식 플레이어로 {player.time}부터 재생합니다.</p>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          {items.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              picked={picks[item.id] ?? { choice: "", custom: "" }}
              onPick={(next) => setPicks((current) => ({ ...current, [item.id]: next }))}
              onSeek={(time) => setPlayer((current) => ({ time, clicks: current.clicks + 1 }))}
            />
          ))}
          {failure}
          <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t bg-background py-3">
            <span className="text-sm text-muted-foreground">
              {left > 0 ? `${left}곳 남았습니다. 모두 고르면 문서를 만듭니다.` : "모두 골랐습니다."}
            </span>
            <Button size="lg" disabled={left > 0 || busy} onClick={() => onSubmit(decisions)}>
              문서 만들기
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
