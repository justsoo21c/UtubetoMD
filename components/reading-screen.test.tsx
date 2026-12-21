import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { ReadingScreen } from "@/components/reading-screen";
import type { JobView } from "@/lib/jobs";

const job = (over: Partial<JobView> = {}): JobView => ({
  videoId: "FTeWElC_TN4",
  phase: "reading2",
  phaseStartedAt: 0,
  passMs: [60000, null],
  keptFirst: false,
  ...over,
});
const noop = () => {};
const NOTE = "기본 모델이 막혀 대체 모델 사용";

test("대체 모델로 넘어간 단계 줄에만 그 사실을 보여 준다 (수용 기준 31)", () => {
  render(<ReadingScreen job={job({ fellBack: ["reading2"] })} onStop={noop} onHome={noop} />);
  const notes = screen.getAllByText(NOTE);
  expect(notes).toHaveLength(1);
  expect(notes[0].closest("li")?.textContent).toContain("2차 읽기");
});

test("넘어간 단계가 없으면 아무것도 덧붙이지 않는다", () => {
  render(<ReadingScreen job={job({ fellBack: [] })} onStop={noop} onHome={noop} />);
  expect(screen.queryByText(NOTE)).toBeNull();
});

test("모델 기록이 없는 작업도 그대로 그린다", () => {
  render(<ReadingScreen job={job()} onStop={noop} onHome={noop} />);
  expect(screen.queryByText(NOTE)).toBeNull();
});

test("분당 한도를 기다리는 중이면 지금 단계 줄에 알린다 (수용 기준 35)", () => {
  render(<ReadingScreen job={job({ waiting: true })} onStop={noop} onHome={noop} />);
  const notes = screen.getAllByText("분당 사용 한도에 걸려 잠시 기다리는 중");
  expect(notes).toHaveLength(1);
  expect(notes[0].closest("li")?.textContent).toContain("2차 읽기");
});

test("기다리는 중이 아니면 알리지 않는다", () => {
  render(<ReadingScreen job={job({ waiting: false })} onStop={noop} onHome={noop} />);
  expect(screen.queryByText("분당 사용 한도에 걸려 잠시 기다리는 중")).toBeNull();
});
