import { expect, test, type Page } from "@playwright/test";

const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const hasCredentials = Boolean(email && password);

async function signIn(page: Page) {
  await page.goto("/dang-nhap");
  await page.getByLabel("Email công việc").fill(email!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.waitForURL(
    (url) =>
      url.pathname.startsWith("/app") || url.pathname.startsWith("/onboarding"),
    { timeout: 20_000 },
  );

  expect(
    new URL(page.url()).pathname,
    "E2E account must already belong to an active workspace.",
  ).toMatch(/^\/app(?:\/|$)/);
}

async function expectWorkspaceRoute(
  page: Page,
  route: string,
  heading: RegExp,
) {
  const errors: string[] = [];
  const onConsole = (message: { type(): string; text(): string }) => {
    if (message.type() === "error") errors.push(message.text());
  };
  const onPageError = (error: Error) => errors.push(error.message);
  page.on("console", onConsole);
  page.on("pageerror", onPageError);

  const response = await page.goto(route);
  expect(response?.status(), route).toBeLessThan(500);

  await expect(page).toHaveURL(new RegExp(`${route.replaceAll("/", "\\/")}`));
  await expect(
    page.getByRole("heading", { level: 1, name: heading }),
  ).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);

  page.off("console", onConsole);
  page.off("pageerror", onPageError);
}

test.describe("authenticated critical workspace flows", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(
      !hasCredentials,
      "Set E2E_EMAIL and E2E_PASSWORD for an active workspace user.",
    );
    await signIn(page);
  });

  test("customer, contact and opportunity lists are reachable", async ({
    page,
  }) => {
    await expectWorkspaceRoute(page, "/app/khach-hang", /^Khách hàng/);
    await expectWorkspaceRoute(page, "/app/lien-he", /^Liên hệ/);
    await expectWorkspaceRoute(page, "/app/co-hoi", /^Cơ hội$/);
  });

  test("critical CRM create forms expose their required controls", async ({
    page,
  }) => {
    await expectWorkspaceRoute(
      page,
      "/app/khach-hang/new",
      /^Thêm khách hàng$/,
    );
    await expect(page.getByLabel("Tên khách hàng *")).toBeVisible();

    await expectWorkspaceRoute(page, "/app/lien-he/new", /^Thêm liên hệ$/);
    await expect(page.getByLabel("Khách hàng *")).toBeVisible();
    await expect(page.getByLabel("Họ và tên *")).toBeVisible();

    await expectWorkspaceRoute(page, "/app/co-hoi/new", /^Thêm cơ hội$/);
    await expect(page.getByLabel("Tên cơ hội *")).toBeVisible();
    await expect(page.getByLabel("Pipeline *")).toBeVisible();
    await expect(page.getByLabel("Giai đoạn *")).toBeVisible();
  });

  test("quotation, order and payment workspaces are reachable when shipped", async ({
    page,
  }) => {
    await expectWorkspaceRoute(page, "/app/bao-gia", /Báo giá/);
    await expectWorkspaceRoute(page, "/app/don-hang", /Đơn hàng/);
    await expectWorkspaceRoute(page, "/app/thanh-toan", /Thanh toán|Công nợ/);
  });

  test("authenticated mobile workspace has no horizontal overflow", async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "mobile",
      "Overflow assertion is specific to the mobile Playwright project.",
    );

    await expectWorkspaceRoute(page, "/app/khach-hang", /^Khách hàng/);
    const dimensions = await page.evaluate(() => ({
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: Math.max(
        document.documentElement.scrollWidth,
        document.body.scrollWidth,
      ),
    }));
    expect(dimensions.documentWidth).toBeLessThanOrEqual(
      dimensions.viewportWidth + 1,
    );
  });
});
