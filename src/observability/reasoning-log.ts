import chalk from "chalk";
import type { ReasoningStep, AgentRun, AgentStatus } from "../core/types.js";
import { randomUUID } from "crypto";

// ═══════════════════════════════════════════════════
// REASONING LOGGING — "LLM-ի մտքերը" capture անել
//
// Senior engineer-ը ՄԻՇՏ log-ում է.
// 1. Ամեն tool call (ինչ, ինչու, ինչ արդյունք)
// 2. LLM-ի reasoning-ը (ինչ էր "մտածում")
// 3. Timing (performance issues-ի հայտնաբերում)
// 4. Confidence scores (hallucination risk)
// ═══════════════════════════════════════════════════

export class ReasoningLogger {
  private currentRun: AgentRun | null = null;
  private allRuns: AgentRun[] = [];

  startRun(userMessage: string): AgentRun {
    this.currentRun = {
      runId: randomUUID(),
      startTime: new Date(),
      status: "idle",
      userMessage,
      steps: [],
    };

    this.allRuns.push(this.currentRun);
    this.printHeader(userMessage);
    return this.currentRun;
  }

  log(step: Omit<ReasoningStep, "id" | "timestamp">): void {
    if (!this.currentRun) return;

    const fullStep: ReasoningStep = {
      id: randomUUID(),
      timestamp: new Date(),
      ...step,
    };

    this.currentRun.steps.push(fullStep);
    this.printStep(fullStep);
  }

  setStatus(status: AgentStatus, reason?: string): void {
    if (!this.currentRun) return;
    this.currentRun.status = status;
    if (reason) this.currentRun.failureReason = reason;
  }

  endRun(finalAnswer?: string, iterationsUsed?: number): AgentRun {
    if (!this.currentRun) throw new Error("No active run");

    this.currentRun.endTime = new Date();
    this.currentRun.finalAnswer = finalAnswer;

    const duration =
      this.currentRun.endTime.getTime() - this.currentRun.startTime.getTime();

    // ← ՆՈՐ — pass iterations
    this.printSummary(this.currentRun, duration, iterationsUsed ?? 0);

    const run = this.currentRun;
    this.currentRun = null;
    return run;
  }

  getAllRuns(): AgentRun[] {
    return this.allRuns;
  }

  // ─── Pretty printing ──────────────────────────────
  private printHeader(message: string): void {
    console.log("\n" + chalk.bgBlue.white.bold(" 🤖 AGENT RUN STARTED "));
    console.log(chalk.blue("━".repeat(60)));
    console.log(chalk.white.bold("📝 Task: ") + chalk.yellow(message));
    console.log(chalk.blue("━".repeat(60)));
  }

  private printStep(step: ReasoningStep): void {
    const time = step.timestamp.toISOString().split("T")[1].slice(0, 12);
    const prefix = chalk.gray(`[${time}] [iter:${step.iteration}]`);

    switch (step.type) {
      case "thought":
        console.log(
          `\n${prefix} ${chalk.cyan("💭 THINKING")}\n` +
            chalk.cyan(this.indent(step.content)),
        );
        break;

      case "tool_call":
        console.log(
          `\n${prefix} ${chalk.yellow("🔧 TOOL CALL:")} ${chalk.yellow.bold(step.toolName)}`,
        );
        console.log(
          chalk.gray("   Input: ") +
            chalk.white(
              JSON.stringify(step.toolInput, null, 2).split("\n").join("\n   "),
            ),
        );

        // Hallucination risk indicator
        if (step.hallucinationRisk === "high") {
          console.log(chalk.red("   ⚠️  HIGH HALLUCINATION RISK — BLOCKED"));
        } else if (step.hallucinationRisk === "medium") {
          console.log(
            chalk.yellow(
              "   ⚠️  Medium hallucination risk — proceed with caution",
            ),
          );
        }
        break;

      case "tool_result":
        const success = step.toolResult?.success;
        const icon = success ? "✅" : "❌";
        const color = success ? chalk.green : chalk.red;
        console.log(
          `${prefix} ${icon} ${color("TOOL RESULT")} ` +
            chalk.gray(`(${step.toolResult?.executionMs}ms)`),
        );
        if (!success) {
          console.log(chalk.red("   Error: " + step.toolResult?.error));
        }
        break;

      case "final_answer":
        console.log(
          `\n${prefix} ${chalk.green.bold("✨ FINAL ANSWER")}\n` +
            chalk.green(this.indent(step.content)),
        );
        break;

      case "error":
        console.log(
          `\n${prefix} ${chalk.red.bold("💥 ERROR")}\n` +
            chalk.red(this.indent(step.content)),
        );
        break;
    }
  }

  private printSummary(
    run: AgentRun,
    durationMs: number,
    iterations: number,
  ): void {
    const success = run.status === "completed";
    const icon = success ? "✅" : "❌";
    const toolCalls = run.steps.filter((s) => s.type === "tool_call").length;

    console.log("\n" + chalk.blue("━".repeat(60)));
    console.log(chalk.white.bold(`${icon} RUN SUMMARY`));
    console.log(
      chalk.gray(`  Status:     `) +
        (success ? chalk.green(run.status) : chalk.red(run.status)),
    );
    console.log(chalk.gray(`  Duration:   `) + chalk.white(`${durationMs}ms`));
    console.log(chalk.gray(`  Iterations: `) + chalk.white(iterations)); // ← fixed
    console.log(chalk.gray(`  Tool calls: `) + chalk.white(toolCalls));
    if (!success) {
      console.log(chalk.gray(`  Failure:    `) + chalk.red(run.failureReason));
    }
    console.log(chalk.blue("━".repeat(60)));
  }

  private indent(text: string, spaces = 2): string {
    return text
      .split("\n")
      .map((l) => " ".repeat(spaces) + l)
      .join("\n");
  }
}
