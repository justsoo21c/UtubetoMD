import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { ReviewScreen } from "@/components/review-screen";
import type { ReviewItem } from "@/lib/types";

const mismatch: ReviewItem = {
  id: "i1",
  strategyName: "전략 1 듀얼 모멘텀",
  section: "rule",
  label: "매수·순위 기준",
  reason: "mismatch",
  source: "speech",
  time: "10:31",
  first: "최근 14일",
  second: "최근 40일",
  secondRead: null,
  interpretations: [],
};

const vague: ReviewItem = {
  ...mismatch,
  id: "i2",
  label: "MDD",
  reason: "ambiguous",
  source: "screen_table",
  time: "11:02",
  quote: "MDD는 73%",
  why: "필터를 켠 값인지 불분명",
  first: "73%",
  second: "73%",
  secondRead: null,
  interpretations: ["필터를 끈 값", "필터를 켠 값"],
};

const setup = (items: ReviewItem[]) => {
  const onSubmit = vi.fn();
  render(<ReviewScreen videoId="FTeWElC_TN4" items={items} agreedCount={41} onSubmit={onSubmit} />);
  return onSubmit;
};

const card = (name: RegExp) => within(screen.getByRole("group", { name }));
const make = () => screen.getByRole("button", { name: "문서 만들기" });

describe("확인 필요 화면", () => {
  test("카드에 전략과 항목, 이유, 출처, 시점, 두 값을 보여 준다 (수용 기준 9)", () => {
    setup([mismatch, vague]);
    const first = card(/매수·순위 기준/);
    for (const text of ["두 번 읽기가 다름", "말", "최근 14일", "최근 40일"]) {
      expect(first.getAllByText(new RegExp(text)).length).toBeGreaterThan(0);
    }
    expect(first.getByRole("button", { name: /10:31/ })).toBeInTheDocument();
    const second = card(/MDD/);
    expect(second.getByText("영상이 모호함")).toBeInTheDocument();
    expect(second.getByText("화면 표")).toBeInTheDocument();
    expect(second.getByRole("radio", { name: "필터를 켠 값" })).toBeInTheDocument();
    expect(second.queryByRole("radio", { name: /1차 값/ })).not.toBeInTheDocument();
  });

  test("시점 버튼을 누르면 그 시점부터 유튜브 공식 플레이어를 튼다 (수용 기준 10)", () => {
    setup([mismatch, vague]);
    fireEvent.click(screen.getByRole("button", { name: /11:02/ }));
    expect(screen.getByTitle("유튜브 플레이어")).toHaveAttribute(
      "src",
      "https://www.youtube.com/embed/FTeWElC_TN4?start=662&autoplay=1&rel=0",
    );
  });

  test("모두 고르기 전에는 문서를 만들 수 없고 남은 수가 보인다 (수용 기준 11·12)", () => {
    const onSubmit = setup([mismatch, vague]);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("확인할 곳 2곳");
    expect(make()).toBeDisabled();

    fireEvent.click(card(/매수·순위 기준/).getByRole("radio", { name: "직접 고치기" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("확인할 곳 2곳");
    fireEvent.change(card(/매수·순위 기준/).getByRole("textbox", { name: "고친 값" }), { target: { value: "21일" } });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("확인할 곳 1곳");

    fireEvent.click(card(/MDD/).getByRole("radio", { name: "모호한 채로 남기기" }));
    expect(make()).toBeEnabled();
    fireEvent.click(make());
    expect(onSubmit).toHaveBeenCalledWith({ i1: { choice: "custom", value: "21일" }, i2: { choice: "ambiguous" } });
  });

  test("확인할 곳이 없으면 같았다는 안내와 문서 보기만 보인다 (수용 기준 13)", () => {
    const onSubmit = setup([]);
    expect(screen.getByText("두 번 읽은 결과가 모두 같았습니다")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByTitle("유튜브 플레이어")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "문서 보기" }));
    expect(onSubmit).toHaveBeenCalledWith({});
  });
});

describe("대체 모델 경고 (수용 기준 36)", () => {
  const warning = "대체 모델로 처리한 단계: 1차 읽기 (gemini-3.5-flash-lite). 영상 시점으로 직접 대조해 주세요.";

  test("확인 카드가 있는 화면 위쪽에 경고를 보인다", () => {
    render(<ReviewScreen videoId="FTeWElC_TN4" items={[mismatch]} agreedCount={3} warning={warning} onSubmit={vi.fn()} />);
    expect(screen.getByText(warning)).toBeTruthy();
  });

  test("확인할 곳이 0곳인 화면에도 경고를 보인다", () => {
    render(<ReviewScreen videoId="FTeWElC_TN4" items={[]} agreedCount={3} warning={warning} onSubmit={vi.fn()} />);
    expect(screen.getByText(warning)).toBeTruthy();
  });

  test("경고가 없으면 아무것도 보이지 않는다", () => {
    render(<ReviewScreen videoId="FTeWElC_TN4" items={[mismatch]} agreedCount={3} onSubmit={vi.fn()} />);
    expect(screen.queryByText(/대체 모델/)).toBeNull();
  });
});
