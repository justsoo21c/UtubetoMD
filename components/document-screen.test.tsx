import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { DocumentScreen } from "@/components/document-screen";

test("미리보기는 기간의 물결표를 취소선으로 바꾸지 않는다", () => {
  const value = "2020~26년 (비교 자료는 2018~2026)";
  const { container } = render(
    <DocumentScreen
      job={{
        videoId: "FTeWElC_TN4",
        phase: "done",
        phaseStartedAt: 0,
        passMs: [null, null],
        keptFirst: false,
        document: {
          path: "C:\\output\\a.md",
          markdown: `---\ntitle: "a"\n---\n\n| 항목 | 규칙 |\n|---|---|\n| 백테스트 기간 | ${value} |\n`,
          request: "요청",
          converted: "2026-12-15",
          counts: { ownerChecked: 0, ambiguous: 0, notInVideo: 0 },
          origin: "saved" as const,
        },
      }}
    />,
  );

  expect(screen.getByRole("cell", { name: value })).toBeTruthy();
  expect(container.querySelector("del")).toBeNull();
});

test("대체 모델이 처리한 단계가 있으면 완성 화면 위쪽에 경고를 보인다 (수용 기준 36)", () => {
  const base = {
    videoId: "FTeWElC_TN4",
    phase: "done" as const,
    phaseStartedAt: 0,
    passMs: [null, null],
    keptFirst: false,
    document: {
      path: "C:\\output\\a.md",
      markdown: "---\ntitle: \"a\"\n---\n\n# a\n",
      request: "요청",
      converted: "2026-12-21",
      counts: { ownerChecked: 0, ambiguous: 0, notInVideo: 0 },
      origin: "saved" as const,
    },
  };
  const { unmount } = render(
    <DocumentScreen job={{ ...base, models: { reading1: "gemini-3.5-flash-lite" }, fellBack: ["reading1"] }} />,
  );
  expect(screen.getByText(/대체 모델로 처리한 단계: 1차 읽기 \(gemini-3\.5-flash-lite\)/)).toBeTruthy();
  unmount();

  render(<DocumentScreen job={base} />);
  expect(screen.queryByText(/대체 모델로 처리한 단계/)).toBeNull();
});

const doc = (document: object) => ({
  videoId: "FTeWElC_TN4",
  phase: "done" as const,
  phaseStartedAt: 0,
  passMs: [null, null],
  keptFirst: false,
  document: {
    path: "C:\\output\\a.md",
    markdown: "---\ntitle: \"a\"\n---\n\n# a\n",
    request: "요청",
    converted: "2026-12-15",
    counts: { ownerChecked: 3, ambiguous: 1, notInVideo: 4 },
    origin: "saved" as const,
    ...document,
  },
});

test("방금 만든 문서는 지금까지의 제목과 문구 그대로다 (수용 기준 10)", () => {
  render(<DocumentScreen job={doc({})} />);
  expect(screen.getByRole("heading", { level: 1, name: "문서가 저장됐습니다" })).toBeTruthy();
  expect(screen.queryByText(/바꿨습니다/)).toBeNull();
  expect(screen.queryByText(/다시 읽지 않고/)).toBeNull();
});

test("열어 본 문서는 '저장된 문서입니다'와 변환 날짜를 보인다 (수용 기준 6)", () => {
  render(<DocumentScreen job={doc({ origin: "opened" })} />);
  expect(screen.getByRole("heading", { level: 1, name: "저장된 문서입니다" })).toBeTruthy();
  expect(screen.getByText("2026-12-15에 변환한 문서를 다시 읽지 않고 열었습니다.")).toBeTruthy();
  expect(screen.getByText(/확인 3곳 반영 · 모호 1곳 · 영상에 없음 4곳/)).toBeTruthy();
});

test("열어 본 문서의 날짜를 모르면 날짜 없이 말한다 (수용 기준 6)", () => {
  render(<DocumentScreen job={doc({ origin: "opened", converted: null })} />);
  expect(screen.getByText("저장된 문서를 다시 읽지 않고 열었습니다.")).toBeTruthy();
  expect(screen.queryByText(/null|undefined/)).toBeNull();
});

test("머리를 읽지 못한 문서는 확인 개수 줄을 지어내지 않는다 (수용 기준 6)", () => {
  render(<DocumentScreen job={doc({ origin: "opened", counts: null })} />);
  expect(screen.queryByText(/확인 \d+곳 반영/)).toBeNull();
  expect(screen.queryByText(/사장 확인/)).toBeNull();
  expect(screen.getByText("요청 복사")).toBeTruthy();
});

test("다시 변환한 문서는 예전 문서를 바꿨다고 알리고 제목은 그대로다 (수용 기준 11)", () => {
  render(<DocumentScreen job={doc({ origin: "replaced", previousConverted: "2026-12-15", converted: "2026-12-22" })} />);
  expect(screen.getByRole("heading", { level: 1, name: "문서가 저장됐습니다" })).toBeTruthy();
  expect(screen.getByText("2026-12-15에 만든 예전 문서를 이 문서로 바꿨습니다.")).toBeTruthy();
  expect(screen.getByText(/2026-12-22 변환/)).toBeTruthy();
});

test("바꾼 예전 문서의 날짜를 모르면 날짜 없이 말한다 (수용 기준 11)", () => {
  render(<DocumentScreen job={doc({ origin: "replaced" })} />);
  expect(screen.getByText("예전 문서를 이 문서로 바꿨습니다.")).toBeTruthy();
});
