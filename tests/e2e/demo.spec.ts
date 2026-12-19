import { test, expect } from "@playwright/test";

test("Quản lý cơ hội từ tiếp cận đến chốt", async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/demo");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const fit = async () =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBeTruthy();
  await expect(
    page.getByText("Máy ly tâm lạnh", { exact: true }),
  ).toBeVisible();
  await fit();
  await button("Thêm cơ hội").click();
  await page.getByLabel("Sản phẩm / dịch vụ").fill("Máy đo quang");
  await page.getByLabel("Khách hàng", { exact: true }).fill("Đông Á");
  await page.getByLabel("Giá trị (VND)").fill("10000000");
  await button("Lưu cơ hội").click();
  await page.reload();
  await page.getByLabel("Tìm cơ hội").fill("dong a");
  await expect(page.locator(".deal")).toHaveCount(1);
  await page.getByText("Máy đo quang", { exact: true }).click();
  await page.getByLabel("Giai đoạn").selectOption({ label: "Đã thắng" });
  await button("Lưu cơ hội").click();
  await expect(page.getByTestId("metric-2")).toHaveText("334 tr");
  await button("Dạng danh sách").click();
  await fit();
  await page.getByRole("button", { name: /^Đến hạn/ }).click();
  await expect(page.locator(".deal")).toHaveCount(3);
  await button("Khôi phục mẫu").click();
  await button("Khôi phục").click();
  await expect(page.getByTestId("metric-2")).toHaveText("324 tr");
  await expect(page.locator(".deal")).toHaveCount(10);
  expect(errors).toEqual([]);
});

test("Di chuyển thẻ và in báo giá mẫu", async ({ page }, info) => {
  test.skip(
    info.project.name !== "chromium",
    "Chỉ kiểm tra kéo thả bằng chuột trên máy tính",
  );
  await page.goto("/demo");
  const deal = page.locator(".deal").filter({ hasText: "Máy ly tâm lạnh" });
  await deal.dragTo(page.locator(".laneTitle").last());
  await expect(page.getByTestId("metric-2")).toHaveText("409 tr");
  await deal.click();
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute("data-print", "yes");
  });
  await page.getByRole("button", { name: "In báo giá" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-print", "yes");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".quote")).toBeVisible();
  await expect(page.locator(".quote")).toContainText("85.000.000");
});
