import { OllamaClient } from "../core/ollama-client.js";
import { BrowserManager } from "./browser-manager.js";
import type { OllamaTool } from "../core/ollama-client.js";
import chalk from "chalk";

// ═══════════════════════════════════════════════════
// BROWSER AGENT
//
// Ինչպես է աշխատում.
// 1. LLM-ը ստանում է page snapshot (text + inputs + buttons)
// 2. LLM-ը որոշում է — ի՞նչ action կատարի
// 3. BrowserManager-ը execute է անում action-ը
// 4. LLM-ը ստանում է արդյունքը և նոր snapshot-ը
// 5. Repeat մինչ goal-ը հասնի կամ fail
//
// KEY INSIGHT — LLM-ը browser-ը չի "տեսնում"։
// Նա կարդում է TEXT snapshot — inputs, buttons, links։
// Սա ավելի reliable-ն է քան screenshot OCR-ը։
// ═══════════════════════════════════════════════════

export interface ApplicationData {
  full_name: string;
  email: string;
  phone?: string;
  cover_letter?: string;
  linkedin_url?: string;
  portfolio_url?: string;
  years_experience?: number;
  current_role?: string;
}

export class BrowserAgent {
  private llm: OllamaClient;
  private browser: BrowserManager;
  private failedSelectors = new Set<string>();
  private filledFields = new Set<string>(); // ← ՆՈՐ

  constructor() {
    this.llm = new OllamaClient("qwen3-coder:30b", 0);
    this.browser = new BrowserManager();
  }

  // ─── Main: apply to a job ─────────────────────
  async applyToJob(params: {
  jobUrl: string;
  applicant: ApplicationData;
  jobTitle: string;
}): Promise<{ success: boolean; steps: string[]; screenshots: string[] }> {
  const steps: string[] = [];
  const screenshots: string[] = [];

  this.failedSelectors.clear();
  this.filledFields.clear();

  await this.browser.launch(false);

  try {
    // Navigate
    const navResult = await this.browser.navigate(params.jobUrl);
    if (!navResult.success) throw new Error(navResult.message);
    if (navResult.screenshotPath) screenshots.push(navResult.screenshotPath);
    steps.push(`Opened: ${params.jobUrl}`);

    // ── Phase 1: Get snapshot once ────────────────
    const snapshot = await this.browser.getSnapshot();

    console.log(chalk.cyan(`\n  📋 Found ${snapshot.inputFields.length} fields, ${snapshot.buttons.length} buttons`));

    // ── Phase 2: Ask LLM for FULL plan (one shot) ─
    // LLM-ը մեկ անգամ բոլոր field mappings-ը տալիս է
    const plan = await this.buildFillPlan(snapshot, params.applicant, params.jobTitle);

    console.log(chalk.cyan(`\n  🤖 LLM fill plan: ${plan.length} fields to fill`));

    // ── Phase 3: Execute plan (no LLM in loop) ────
    for (const item of plan) {
      console.log(chalk.gray(`\n  [Field] ${item.fieldName}`));

      const result = await this.browser.fillInput(
        item.selector,
        item.value,
        item.fieldName
      );

      steps.push(`fill: ${item.fieldName} → ${result.success ? "✅" : "❌"}`);

      if (!result.success) {
        console.log(chalk.yellow(`  ⚠️ Skipping: ${result.message}`));
      }

      await new Promise(r => setTimeout(r, 300));
    }

    // ── Phase 4: Screenshot before submit ─────────
    const beforeSubmit = await this.browser.screenshot("before-submit");
    screenshots.push(beforeSubmit);

    // ── Phase 5: Click submit (deterministic) ─────
    console.log(chalk.cyan("\n  🖱️  Clicking submit..."));

    // Try multiple submit strategies
    const submitStrategies = [
      () => this.browser.clickElement("button[type='submit']", "Submit button"),
      () => this.browser.clickElement("#submit-btn",           "Submit by ID"),
      () => this.browser.clickElement("button",                "First button"),
      () => this.browser.clickElement("input[type='submit']",  "Input submit"),
    ];

    let submitSuccess = false;
    for (const strategy of submitStrategies) {
      const result = await strategy();
      if (result.success) {
        submitSuccess = true;
        steps.push("click: Submit → ✅");
        if (result.screenshotPath) screenshots.push(result.screenshotPath);
        break;
      }
    }

    if (!submitSuccess) {
      steps.push("click: Submit → ❌ not found");
    }

    // ── Phase 6: Wait + final screenshot ──────────
    await new Promise(r => setTimeout(r, 2000));
    const finalShot = await this.browser.screenshot("final");
    screenshots.push(finalShot);

    // Check success — look for success indicators
    const finalSnapshot = await this.browser.getSnapshot();
    const successKeywords = ["success", "submitted", "thank you", "received", "✅"];
    const pageText = finalSnapshot.visibleText.toLowerCase();
    const isSuccess = successKeywords.some(kw => pageText.includes(kw));

    steps.push(`Result: ${isSuccess ? "✅ Submitted" : "⚠️ Unknown"}`);

    this.printSummary(isSuccess || submitSuccess, steps, screenshots);
    return { success: isSuccess || submitSuccess, steps, screenshots };

  } finally {
    await new Promise(r => setTimeout(r, 2000));
    await this.browser.close();
  }
}

// ── NEW: LLM builds fill plan ONCE ──────────────────
private async buildFillPlan(
  snapshot: Awaited<ReturnType<BrowserManager["getSnapshot"]>>,
  applicant: ApplicationData,
  jobTitle: string
): Promise<Array<{ selector: string; value: string; fieldName: string }>> {

  const tools: OllamaTool[] = [
    {
      type: "function",
      function: {
        name: "submit_fill_plan",
        description: "Submit the complete plan for filling all form fields",
        parameters: {
          type: "object",
          properties: {
            fields: {
              type: "array",
              description: "All fields to fill",
              items: {
                type: "object",
                properties: {
                  selector:   { type: "string", description: "Exact css_selector from form fields list" },
                  value:      { type: "string", description: "Value to fill in" },
                  field_name: { type: "string", description: "Human-readable field name" },
                },
                required: ["selector", "value", "field_name"],
              },
            },
          },
          required: ["fields"],
        },
      },
    },
  ];

  const prompt = `Map applicant data to form fields. Return a fill plan.

JOB: ${jobTitle}
APPLICANT:
  full_name: ${applicant.full_name}
  email: ${applicant.email}
  phone: ${applicant.phone ?? ""}
  experience_years: ${applicant.years_experience ?? ""}
  linkedin_url: ${applicant.linkedin_url ?? ""}
  cover_letter: ${applicant.cover_letter ?? ""}

FORM FIELDS (use css_selector EXACTLY as shown):
${JSON.stringify(snapshot.inputFields, null, 2)}

Call submit_fill_plan with ALL relevant fields mapped to applicant data.
Skip fields that don't match any applicant data (radio, checkbox, etc).`;

  const response = await this.llm.chatWithTools(
    [{ role: "user", content: prompt }],
    tools
  );

  // Parse plan from tool call
  const toolCall = response.toolCalls.find(
    t => t.function.name === "submit_fill_plan"
  );

  if (!toolCall) {
    console.log(chalk.yellow("  ⚠️ LLM did not return fill plan — using defaults"));
    return this.buildDefaultPlan(snapshot.inputFields, applicant);
  }

  const fields = toolCall.function.arguments.fields as Array<{
    selector: string;
    value: string;
    field_name: string;
  }>;

  return fields.map(f => ({
    selector:  f.selector,
    value:     f.value,
    fieldName: f.field_name,
  }));
}

// ── Fallback: rule-based mapping ────────────────────
private buildDefaultPlan(
  inputFields: Array<{ name: string; id: string; label: string; placeholder: string; css_selector?: string }>,
  applicant: ApplicationData
): Array<{ selector: string; value: string; fieldName: string }> {
  const plan: Array<{ selector: string; value: string; fieldName: string }> = [];

  const mappings: Array<{
    keywords: string[];
    value: string | number | undefined;
    label: string;
  }> = [
    { keywords: ["name", "fullname", "full_name"],  value: applicant.full_name,        label: "Full Name" },
    { keywords: ["email", "mail"],                  value: applicant.email,             label: "Email" },
    { keywords: ["phone", "tel", "mobile"],         value: applicant.phone,             label: "Phone" },
    { keywords: ["experience", "years"],            value: applicant.years_experience,  label: "Experience" },
    { keywords: ["linkedin"],                       value: applicant.linkedin_url,      label: "LinkedIn" },
    { keywords: ["cover", "letter", "message", "comments"], value: applicant.cover_letter, label: "Cover Letter" },
  ];

  for (const field of inputFields) {
    const fieldKey = `${field.name} ${field.id} ${field.label} ${field.placeholder}`.toLowerCase();
    const selector = field.css_selector || (field.id ? `#${field.id}` : `[name="${field.name}"]`);

    for (const mapping of mappings) {
      if (mapping.value && mapping.keywords.some(kw => fieldKey.includes(kw))) {
        plan.push({ selector, value: String(mapping.value), fieldName: mapping.label });
        break;
      }
    }
  }

  return plan;
}

  // ─── LLM Decision ────────────────────────────────
  // failedSelectors track արա
  private failedSelectors = new Set<string>();

  private async askLLM(
    snapshot: {
      url: string;
      title: string;
      visibleText: string;
      inputFields: unknown[];
      buttons: unknown[];
    },
    applicant: ApplicationData,
    jobTitle: string,
    previousSteps: string[],
  ): Promise<{
    action: string;
    selector?: string;
    value?: string;
    description: string;
    success?: boolean;
  } | null> {
    const tools: OllamaTool[] = [
      {
        type: "function",
        function: {
          name: "fill_field",
          description: "Fill a form input field with a value",
          parameters: {
            type: "object",
            properties: {
              selector: {
                type: "string",
                description: "CSS selector, placeholder, or label text",
              },
              value: { type: "string", description: "Value to type" },
              description: {
                type: "string",
                description: "What field this is",
              },
            },
            required: ["selector", "value", "description"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "click_button",
          description: "Click a button or link",
          parameters: {
            type: "object",
            properties: {
              selector: {
                type: "string",
                description: "Button text, CSS selector, or aria label",
              },
              description: {
                type: "string",
                description: "What this click does",
              },
            },
            required: ["selector", "description"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "mark_done",
          description: "Mark the task as complete or failed",
          parameters: {
            type: "object",
            properties: {
              success: { type: "string", description: "true or false" },
              description: {
                type: "string",
                description: "What was accomplished",
              },
            },
            required: ["success", "description"],
          },
        },
      },
    ];

    const alreadyFilled =
      this.filledFields.size > 0
        ? `\nALREADY FILLED (skip these): ${[...this.filledFields].join(", ")}`
        : "";

    const failedInfo =
      this.failedSelectors.size > 0
        ? `\nFAILED SELECTORS (do NOT use): ${[...this.failedSelectors].join(", ")}`
        : "";

    const prompt = `You are filling a job application form in a browser.

JOB: ${jobTitle}
APPLICANT:
- Full Name: ${applicant.full_name}
- Email: ${applicant.email}
- Phone: ${applicant.phone ?? ""}
- Experience: ${applicant.years_experience ?? ""} years
- LinkedIn: ${applicant.linkedin_url ?? ""}
- Cover Letter: ${applicant.cover_letter ?? ""}

FORM FIELDS AVAILABLE (use css_selector exactly):
${JSON.stringify(snapshot.inputFields, null, 2)}

BUTTONS: ${JSON.stringify(snapshot.buttons)}
${alreadyFilled}
${failedInfo}

RULES:
1. Fill ONE field per action
2. Use the exact css_selector from FORM FIELDS
3. Skip already filled fields
4. After ALL fields filled → click submit button
5. After submit success → call mark_done(success=true)`;

    const response = await this.llm.chatWithTools(
      [{ role: "user", content: prompt }],
      tools,
    );

    if (response.toolCalls.length === 0) return null;

    const call = response.toolCalls[0];
    const args = call.function.arguments;

    if (call.function.name === "fill_field") {
      return {
        action: "fill",
        selector: args.selector as string,
        value: args.value as string,
        description: args.description as string,
      };
    }

    if (call.function.name === "click_button") {
      return {
        action: "click",
        selector: args.selector as string,
        description: args.description as string,
      };
    }

    if (call.function.name === "mark_done") {
      return {
        action: "done",
        description: args.description as string,
        success: args.success === "true",
      };
    }

    return null;
  }

  // ─── Execute action ───────────────────────────────
  private async executeAction(
    decision: {
      action: string;
      selector?: string;
      value?: string;
      description: string;
      success?: boolean;
    },
    _applicant: ApplicationData,
  ) {
    switch (decision.action) {
      case "fill":
      case "fill":
        const result = await this.browser.fillInput(
          decision.selector!,
          decision.value!,
          decision.description,
        );
        if (result.success) {
          this.filledFields.add(decision.selector!); // ← ՆՈՐ
        } else {
          this.failedSelectors.add(decision.selector!);
        }
        return result;

      case "click":
        return this.browser.clickElement(
          decision.selector!,
          decision.description,
        );

      case "done":
        const screenshot = await this.browser.screenshot("final");
        return {
          success: true,
          message: decision.description,
          screenshotPath: screenshot,
        };

      default:
        return {
          success: false,
          message: `Unknown action: ${decision.action}`,
        };
    }
  }

  // ─── Summary ─────────────────────────────────────
  private printSummary(
    success: boolean,
    steps: string[],
    screenshots: string[],
  ): void {
    console.log("\n" + chalk.bgBlue.white(" 📊 BROWSER AGENT SUMMARY "));
    console.log(chalk.blue("═".repeat(60)));
    console.log(
      `  Result:      ${success ? chalk.green("✅ Applied") : chalk.red("❌ Failed")}`,
    );
    console.log(`  Steps:       ${steps.length}`);
    console.log(`  Screenshots: ${screenshots.length} saved`);
    console.log(chalk.white.bold("\n  Step log:"));
    steps.forEach((s, i) => console.log(`  ${i + 1}. ${s}`));
    console.log(chalk.blue("═".repeat(60)));
  }
}
