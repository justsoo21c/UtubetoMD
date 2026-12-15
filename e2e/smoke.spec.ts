import { expect, test } from "@playwright/test";

// 유료·한도가 있는 Gemini 호출 없이 확인할 수 있는 흐름만 본다.
test("첫 화면이 열리고 받지 않는 링크는 이유를 보여 준다", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("UtubetoMD");

  await page.getByRole("textbox", { name: "유튜브 링크" }).fill("https://www.youtube.com/playlist?list=PL1");
  await page.getByRole("button", { name: "변환 시작" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "재생목록" })).toBeVisible();
});
