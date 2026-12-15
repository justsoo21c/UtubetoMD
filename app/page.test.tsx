import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import Home from "@/app/page";

afterEach(() => vi.unstubAllGlobals());

test("첫 화면은 링크 입력과 변환 시작을 보여 준다", () => {
  render(<Home />);
  expect(screen.getByRole("heading", { level: 1, name: "전략 영상 링크를 넣으세요" })).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "유튜브 링크" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "변환 시작" })).toBeInTheDocument();
});

test("받지 않는 링크는 입력칸 아래에 이유를 보여 준다 (수용 기준 1)", async () => {
  const fetch = vi.fn(async () => Response.json({ reason: "재생목록 링크는 받지 않습니다." }, { status: 400 }));
  vi.stubGlobal("fetch", fetch);
  render(<Home />);
  const input = screen.getByRole("textbox", { name: "유튜브 링크" });
  fireEvent.change(input, { target: { value: "https://www.youtube.com/playlist?list=1" } });
  fireEvent.click(screen.getByRole("button", { name: "변환 시작" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("재생목록 링크는 받지 않습니다.");
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(fetch).toHaveBeenCalledWith("/api/jobs", expect.objectContaining({ method: "POST" }));
});
