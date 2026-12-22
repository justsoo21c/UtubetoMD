import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import Home from "@/app/page";

afterEach(() => {
  vi.unstubAllGlobals();
  // 화면이 주소에 남긴 ?v=가 다음 테스트를 "하던 곳으로 돌아오기"로 시작시키지 않게 한다.
  window.history.replaceState(null, "", "/");
});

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

// ── 이미 변환한 영상 (docs/specs/reconvert-confirmation, 수용 기준 1~12) ──

const EXISTING = { videoId: "FTeWElC_TN4", file: "FTeWElC_TN4_코인-돈-버는-법-3가지.md", converted: "2026-12-15" };
const NOTICE = { reason: "이미 변환한 영상입니다.", existing: EXISTING };

const savedJob = (origin: "opened" | "replaced", extra: object = {}) => ({
  videoId: "FTeWElC_TN4",
  phase: "done",
  phaseStartedAt: 0,
  passMs: [null, null],
  keptFirst: false,
  document: {
    path: "C:\\output\\" + EXISTING.file,
    markdown: "---\ntitle: \"a\"\n---\n\n# 저장된 본문\n",
    request: "요청",
    converted: "2026-12-15",
    counts: { ownerChecked: 3, ambiguous: 1, notInVideo: 4 },
    origin,
    ...extra,
  },
});

const typeLink = () =>
  fireEvent.change(screen.getByRole("textbox", { name: "유튜브 링크" }), {
    target: { value: "https://youtu.be/FTeWElC_TN4" },
  });

async function showNotice() {
  const fetch = vi.fn(async (...[url]: [string, RequestInit?]) => {
    if (url === "/api/jobs") return Response.json(NOTICE, { status: 409 });
    if (url === "/api/jobs/FTeWElC_TN4/existing") return Response.json({ job: savedJob("opened") });
    return Response.json({ job: savedJob("opened") });
  });
  vi.stubGlobal("fetch", fetch);
  render(<Home />);
  typeLink();
  fireEvent.click(screen.getByRole("button", { name: "변환 시작" }));
  await screen.findByText("이미 변환한 영상입니다");
  return fetch;
}

test("이미 변환한 영상이면 안내와 두 버튼을 보이고 변환 시작 버튼은 숨긴다 (수용 기준 1·2)", async () => {
  await showNotice();
  expect(screen.getByText(/2026-12-15에 변환했습니다/)).toBeInTheDocument();
  expect(screen.getByText(EXISTING.file)).toBeInTheDocument();
  expect(
    screen.getByText("다시 변환하면 지금 문서가 새 문서로 바뀝니다. 문서를 직접 고쳤다면 그 내용도 사라집니다."),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "기존 문서 보기" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "다시 변환" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "변환 시작" })).toBeNull();
});

test("변환 날짜를 모르면 날짜 없이 안내한다 (수용 기준 2)", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ...NOTICE, existing: { ...EXISTING, converted: null } }, { status: 409 })));
  render(<Home />);
  typeLink();
  fireEvent.click(screen.getByRole("button", { name: "변환 시작" }));
  await screen.findByText("이미 변환한 영상입니다");
  expect(screen.getByText("이전에 변환했습니다.")).toBeInTheDocument();
});

test("링크를 고치면 안내가 사라지고 변환 시작 버튼이 돌아온다 (수용 기준 4)", async () => {
  await showNotice();
  fireEvent.change(screen.getByRole("textbox", { name: "유튜브 링크" }), { target: { value: "https://youtu.be/abc" } });
  expect(screen.queryByText("이미 변환한 영상입니다")).toBeNull();
  expect(screen.getByRole("button", { name: "변환 시작" })).toBeInTheDocument();
});

test("링크를 지워도 안내가 사라진다 (수용 기준 4)", async () => {
  await showNotice();
  fireEvent.change(screen.getByRole("textbox", { name: "유튜브 링크" }), { target: { value: "" } });
  expect(screen.queryByText("이미 변환한 영상입니다")).toBeNull();
  expect(screen.getByRole("button", { name: "변환 시작" })).toBeInTheDocument();
});

test("기존 문서 보기는 다시 읽지 않고 저장된 문서 화면을 연다 (수용 기준 6)", async () => {
  const fetch = await showNotice();
  fireEvent.click(screen.getByRole("button", { name: "기존 문서 보기" }));
  expect(await screen.findByRole("heading", { level: 1, name: "저장된 문서입니다" })).toBeInTheDocument();
  expect(screen.getByText("2026-12-15에 변환한 문서를 다시 읽지 않고 열었습니다.")).toBeInTheDocument();
  expect(fetch).toHaveBeenCalledWith("/api/jobs/FTeWElC_TN4/existing", expect.objectContaining({ method: "POST" }));
  // 읽기를 시작하는 요청은 처음 시도한 한 번뿐이다.
  expect(fetch.mock.calls.filter(([url]) => url === "/api/jobs")).toHaveLength(1);
});

test("열어 본 문서에서도 요청 복사는 복사 기록을 남긴다 (수용 기준 8)", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const fetch = await showNotice();
  fireEvent.click(screen.getByRole("button", { name: "기존 문서 보기" }));
  await screen.findByRole("heading", { name: "저장된 문서입니다" });
  fireEvent.click(screen.getByRole("button", { name: "요청 복사" }));
  await screen.findByText("복사됨 ✓");
  expect(fetch).toHaveBeenCalledWith("/api/jobs/FTeWElC_TN4/copied", expect.objectContaining({ method: "POST" }));
});

test("다시 변환은 reconvert 표시를 붙여 읽기를 시작한다 (수용 기준 9)", async () => {
  const fetch = await showNotice();
  fetch.mockImplementation(async () => Response.json({ job: { videoId: "FTeWElC_TN4", phase: "checking", phaseStartedAt: 0, passMs: [null, null], keptFirst: false } }));
  fireEvent.click(screen.getByRole("button", { name: "다시 변환" }));
  await waitFor(() => expect(screen.queryByText("이미 변환한 영상입니다")).toBeNull());
  const last = fetch.mock.calls.at(-1)!;
  expect(last[0]).toBe("/api/jobs");
  expect(JSON.parse((last[1] as RequestInit).body as string)).toEqual({ link: "https://youtu.be/FTeWElC_TN4", reconvert: true });
});

test("안내가 떠 있는 동안 처리 중에는 두 버튼이 잠긴다 (겹쳐 누름 방지)", async () => {
  const fetch = await showNotice();
  let release!: () => void;
  fetch.mockImplementation(() => new Promise((resolve) => { release = () => resolve(Response.json({ job: savedJob("opened") })); }));
  fireEvent.click(screen.getByRole("button", { name: "기존 문서 보기" }));
  expect(screen.getByRole("button", { name: "기존 문서 보기" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "다시 변환" })).toBeDisabled();
  release();
  await screen.findByRole("heading", { name: "저장된 문서입니다" });
});

test("기존 문서를 열다 실패하면 이유를 보이고 안내는 그대로 둔다", async () => {
  const fetch = await showNotice();
  fetch.mockImplementation(async () => Response.json({ reason: "저장된 문서를 찾지 못했습니다. 영상 링크부터 다시 시작해 주세요." }, { status: 404 }));
  fireEvent.click(screen.getByRole("button", { name: "기존 문서 보기" }));
  await screen.findByText(/저장된 문서를 찾지 못했습니다/);
});

test("다시 변환한 문서는 예전 문서를 바꿨다고 알린다 (수용 기준 11)", async () => {
  const fetch = await showNotice();
  fetch.mockImplementation(async () => Response.json({ job: savedJob("replaced", { previousConverted: "2026-12-15", converted: "2026-12-22" }) }));
  fireEvent.click(screen.getByRole("button", { name: "다시 변환" }));
  expect(await screen.findByRole("heading", { level: 1, name: "문서가 저장됐습니다" })).toBeInTheDocument();
  expect(screen.getByText("2026-12-15에 만든 예전 문서를 이 문서로 바꿨습니다.")).toBeInTheDocument();
});
