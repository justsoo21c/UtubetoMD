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
