import { expect, test, type Page } from "@playwright/test";

type BrowserProblem = {
  kind: "console" | "pageerror";
  message: string;
};

function collectBrowserProblems(page: Page) {
  const problems: BrowserProblem[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") {
      problems.push({ kind: "console", message: message.text() });
    }
  });
  page.on("pageerror", (error) => {
    problems.push({ kind: "pageerror", message: error.message });
  });

  return problems;
}

async function expectHealthyDocument(page: Page, problems: BrowserProblem[]) {
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.locator("body")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(
    problems,
    problems
      .map((problem) => `${problem.kind}: ${problem.message}`)
      .join("\n"),
  ).toEqual([]);
}

test.describe("public and anonymous baseline", () => {
  test("login renders an accessible, error-free document", async ({ page }) => {
    const problems = collectBrowserProblems(page);

    const response = await page.goto("/dang-nhap");

    expect(response?.status()).toBeLessThan(500);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Đăng nhập vào không gian làm việc",
      }),
    ).toBeVisible();
    await expect(page.getByLabel("Email công việc")).toHaveAttribute(
      "type",
      "email",
    );
    await expect(page.getByLabel("Mật khẩu", { exact: true })).toHaveAttribute(
      "type",
      "password",
    );
    await expect(
      page.getByRole("button", { name: "Đăng nhập" }),
    ).toBeEnabled();
    await expect(
      page.getByRole("link", { name: "Quên mật khẩu?" }),
    ).toHaveAttribute("href", "/quen-mat-khau");

    await expectHealthyDocument(page, problems);
  });

  test("root entry point resolves to the anonymous login experience", async ({
    page,
  }) => {
    const problems = collectBrowserProblems(page);

    const response = await page.goto("/");

    expect(response?.status()).toBeLessThan(500);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Đăng nhập vào không gian làm việc",
      }),
    ).toBeVisible();
    await expectHealthyDocument(page, problems);
  });

  test("protected workspace route redirects an anonymous visitor to login", async ({
    page,
  }) => {
    const problems = collectBrowserProblems(page);
    const attemptedPath = "/app/khach-hang?trang=2";

    const response = await page.goto(attemptedPath);

    expect(response?.status()).toBeLessThan(500);
    await expect(page).toHaveURL(/\/dang-nhap(?:\?|$)/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Đăng nhập vào không gian làm việc",
      }),
    ).toBeVisible();

    const currentUrl = new URL(page.url());
    const redirectTarget = currentUrl.searchParams.get("redirectTo");
    if (redirectTarget !== null) {
      expect(redirectTarget).toBe(attemptedPath);
    }

    await expectHealthyDocument(page, problems);
  });

  test("public account recovery and legal routes do not return server errors", async ({
    page,
  }, testInfo) => {
    testInfo.setTimeout(90_000);
    const routes = [
      "/quen-mat-khau",
      "/magic-link",
      "/dang-ky",
      "/bao-mat",
      "/dieu-khoan",
    ];

    for (const route of routes) {
      const problems = collectBrowserProblems(page);
      const response = await page.goto(route);

      expect(response?.status(), route).toBeLessThan(500);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectHealthyDocument(page, problems);
    }
  });

  test("mobile login has no horizontal document overflow", async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "mobile",
      "Overflow assertion is specific to the mobile Playwright project.",
    );

    const problems = collectBrowserProblems(page);
    await page.goto("/dang-nhap");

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

    await page.keyboard.press("Tab");
    const focusedElement = await page.evaluate(
      () => document.activeElement?.tagName ?? null,
    );
    expect(focusedElement).not.toBe("BODY");
    await expectHealthyDocument(page, problems);
  });
});
