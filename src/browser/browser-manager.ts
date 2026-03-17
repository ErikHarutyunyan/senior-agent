import {
  chromium,
  type Browser,
  type Page,
  type BrowserContext,
} from "playwright";
import chalk from "chalk";

// ═══════════════════════════════════════════════════
// BROWSER MANAGER — Playwright wrapper
//
// Senior pattern-ները.
// • Single browser instance (resource efficient)
// • Screenshot on every action (debugging + verification)
// • Auto-retry on flaky selectors
// • Human-like delays (anti-bot detection)
// ═══════════════════════════════════════════════════

export interface PageSnapshot {
  url: string;
  title: string;
  visibleText: string; // page-ի text content
  inputFields: InputField[];
  buttons: ButtonInfo[];
  links: LinkInfo[];
}

export interface InputField {
  label: string;
  name: string;
  type: string;
  placeholder: string;
  required: boolean;
}

export interface ButtonInfo {
  text: string;
  type: string;
}

export interface LinkInfo {
  text: string;
  href: string;
}

export interface ActionResult {
  success: boolean;
  message: string;
  screenshotPath?: string;
  snapshot?: PageSnapshot;
}

export class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private screenshotDir = "./screenshots";
  private screenshotCount = 0;

  // ─── Launch ─────────────────────────────────────
  async launch(headless = false): Promise<void> {
    // headless=false → կտեսնես browser-ը բացվում է
    this.browser = await chromium.launch({
      headless,
      slowMo: 100, // human-like speed
    });

    this.context = await this.browser.newContext({
      viewport: { width: 1280, height: 720 },
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
        "AppleWebKit/537.36 (KHTML, like Gecko) " +
        "Chrome/120.0.0.0 Safari/537.36",
    });

    this.page = await this.context.newPage();

    // Console errors-ը log արա
    this.page.on("console", (msg) => {
      if (msg.type() === "error") {
        console.log(chalk.red(`  [Browser Error] ${msg.text()}`));
      }
    });

    // Screenshots directory
    const { mkdirSync } = await import("fs");
    try {
      mkdirSync(this.screenshotDir, { recursive: true });
    } catch {}

    console.log(chalk.green("  🌐 Browser launched"));
  }

  // ─── Navigate ────────────────────────────────────
  async navigate(url: string): Promise<ActionResult> {
    if (!this.page) throw new Error("Browser not launched");

    try {
      await this.page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });
      await this.humanDelay(500, 1000);

      const snapshot = await this.getSnapshot();
      const screenshot = await this.screenshot("navigate");

      console.log(chalk.cyan(`  → Navigated: ${url}`));
      return {
        success: true,
        message: `Navigated to ${url}`,
        screenshotPath: screenshot,
        snapshot,
      };
    } catch (err) {
      return { success: false, message: `Navigation failed: ${err}` };
    }
  }

  // ─── Fill input ──────────────────────────────────
  async fillInput(
    selector: string,
    value: string,
    fieldName = "",
  ): Promise<ActionResult> {
    if (!this.page) throw new Error("Browser not launched");

    try {
      // ← ՆՈՐ — Playwright-ի locator directly
      const locator = this.page.locator(selector).first();

      const isVisible = await locator
        .isVisible({ timeout: 3000 })
        .catch(() => false);

      if (!isVisible) {
        // Fallback — try by label text
        const byLabel = this.page
          .getByLabel(fieldName, { exact: false })
          .first();
        const labelVisible = await byLabel
          .isVisible({ timeout: 2000 })
          .catch(() => false);

        if (!labelVisible) {
          return { success: false, message: `Element not found: ${selector}` };
        }

        await byLabel.fill(value);
        console.log(
          chalk.yellow(`  ✏️  Filled "${fieldName}" (by label): ${value}`),
        );
        return { success: true, message: `Filled ${fieldName}: ${value}` };
      }

      await locator.fill(value);
      await this.humanDelay(200, 400);

      console.log(chalk.yellow(`  ✏️  Filled "${fieldName}": ${value}`));
      return { success: true, message: `Filled ${fieldName}: ${value}` };
    } catch (err) {
      return { success: false, message: `Fill failed: ${err}` };
    }
  }

  // ─── Click ──────────────────────────────────────
  async clickElement(
    selector: string,
    description = "",
  ): Promise<ActionResult> {
    if (!this.page) throw new Error("Browser not launched");

    try {
      const el = await this.findElement(selector);
      if (!el)
        return { success: false, message: `Element not found: ${selector}` };

      await el.click();
      await this.humanDelay(300, 800);

      const screenshot = await this.screenshot("click");
      console.log(chalk.yellow(`  🖱️  Clicked: ${description || selector}`));
      return {
        success: true,
        message: `Clicked ${description}`,
        screenshotPath: screenshot,
      };
    } catch (err) {
      return { success: false, message: `Click failed: ${err}` };
    }
  }

  // ─── Get page snapshot (LLM-ի համար) ────────────
  async getSnapshot(): Promise<PageSnapshot> {
    if (!this.page) throw new Error("Browser not launched");

    const [url, title] = await Promise.all([
      this.page.url(),
      this.page.title(),
    ]);

    // Visible text (max 3000 chars)
    const visibleText = await this.page.evaluate(() => {
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT,
        null,
      );
      const texts: string[] = [];
      let node;
      while ((node = walker.nextNode())) {
        const text = node.textContent?.trim();
        if (text && text.length > 1) texts.push(text);
      }
      return texts.join(" ").slice(0, 3000);
    });

    // Input fields
    const inputFields: InputField[] = await this.page.evaluate(() => {
      return Array.from(document.querySelectorAll("input, textarea, select"))
        .slice(0, 20)
        .map((el) => {
          const input = el as HTMLInputElement;
          const label =
            document
              .querySelector(`label[for="${input.id}"]`)
              ?.textContent?.trim() ??
            input.getAttribute("aria-label") ??
            "";

          return {
            label,
            name: input.name || "",
            id: input.id || "", // ← ՆՈՐ
            type: input.type || el.tagName.toLowerCase(),
            placeholder: input.placeholder || "",
            required: input.required,
            // ← ՆՈՐ — LLM-ին ճշգրիտ selector տուր
            css_selector: input.id
              ? `#${input.id}`
              : input.name
                ? `[name="${input.name}"]`
                : "",
          };
        });
    });

    // Buttons
    const buttons: ButtonInfo[] = await this.page.evaluate(() => {
      return Array.from(
        document.querySelectorAll("button, input[type='submit']"),
      )
        .slice(0, 10)
        .map((el) => ({
          text:
            (el as HTMLElement).innerText?.trim() ||
            (el as HTMLInputElement).value ||
            "",
          type: (el as HTMLButtonElement).type || "button",
        }));
    });

    // Links
    const links: LinkInfo[] = await this.page.evaluate(() => {
      return Array.from(document.querySelectorAll("a[href]"))
        .slice(0, 15)
        .map((el) => ({
          text: (el as HTMLElement).innerText?.trim() || "",
          href: (el as HTMLAnchorElement).href || "",
        }))
        .filter((l) => l.text.length > 0);
    });

    return { url, title, visibleText, inputFields, buttons, links };
  }

  // ─── Screenshot ──────────────────────────────────
  async screenshot(label = "step"): Promise<string> {
    if (!this.page) return "";
    this.screenshotCount++;
    const path = `${this.screenshotDir}/${String(this.screenshotCount).padStart(3, "0")}-${label}.png`;
    await this.page.screenshot({ path, fullPage: false });
    return path;
  }

  // ─── Find element (multiple strategies) ──────────
  private async findElement(selector: string) {
    if (!this.page) return null;

    // Strategy 1: direct selector
    try {
      const el = this.page.locator(selector).first();
      if (await el.isVisible({ timeout: 2000 })) return el;
    } catch {}

    // Strategy 2: text-based
    try {
      const el = this.page.getByText(selector, { exact: false }).first();
      if (await el.isVisible({ timeout: 1000 })) return el;
    } catch {}

    // Strategy 3: placeholder
    try {
      const el = this.page.getByPlaceholder(selector, { exact: false }).first();
      if (await el.isVisible({ timeout: 1000 })) return el;
    } catch {}

    // Strategy 4: role
    try {
      const el = this.page.getByRole("button", { name: selector }).first();
      if (await el.isVisible({ timeout: 1000 })) return el;
    } catch {}

    return null;
  }

  // ─── Human-like delay ────────────────────────────
  private humanDelay(min: number, max: number): Promise<void> {
    const ms = min + Math.random() * (max - min);
    return new Promise((r) => setTimeout(r, ms));
  }

  async close(): Promise<void> {
    await this.browser?.close();
    console.log(chalk.gray("  Browser closed"));
  }

  getPage(): Page | null {
    return this.page;
  }
}
