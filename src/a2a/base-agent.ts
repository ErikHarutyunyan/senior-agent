import { OllamaClient } from "../core/ollama-client.js";
import { ReasoningLogger } from "../observability/reasoning-log.js";
import type { AgentCard } from "./agent-card.js";
import type { OllamaTool } from "../core/ollama-client.js";
import chalk from "chalk";

// ═══════════════════════════════════════════════════
// BASE AGENT — բոլոր agents-ի հիմքը
//
// DRY principle — ընդհանուր logic մեկ տեղում.
// • LLM call
// • Tool execution loop
// • Error handling
// • Logging
//
// Յուրաքանչյուր concrete agent-ը override է անում.
// • getTools()      — ի՞նչ tools ունի
// • executeTools()  — ինչպե՞ս execute անի
// • getSystemPrompt() — ի՞նչ դեր ունի
// ═══════════════════════════════════════════════════

export interface AgentTask {
  taskId: string;
  input: Record<string, unknown>;
  context?: string; // parent agent-ի context
}

export interface AgentResult {
  taskId: string;
  agentId: string;
  success: boolean;
  output?: Record<string, unknown>;
  error?: string;
  durationMs: number;
  iterationsUsed: number;
}

export abstract class BaseAgent {
  protected llm: OllamaClient;
  protected logger: ReasoningLogger;
  abstract card: AgentCard;

  constructor() {
    this.llm = new OllamaClient("qwen3-coder:30b", 0);
    this.logger = new ReasoningLogger();
  }

  // Subclass-ները implement են անում
  protected abstract getTools(): OllamaTool[];
  protected abstract executeTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<unknown>;
  protected abstract getSystemPrompt(): string;

  // ─── Universal run loop ───────────────────────
  async run(task: AgentTask): Promise<AgentResult> {
    const start = Date.now();
    const MAX_ITER = 8;
    const MAX_TOOL_CALLS = 15; // ← ՆՈՐ — total tool calls limit

    console.log(
      chalk.bgCyan.black(` 🤖 ${this.card.name} `) +
        chalk.cyan(` starting task: ${task.taskId}`),
    );

    this.logger.startRun(JSON.stringify(task.input));

    const messages = [
      { role: "system" as const, content: this.getSystemPrompt() },
      {
        role: "user" as const,
        content:
          `Task: ${JSON.stringify(task.input)}` +
          (task.context ? `\nContext from orchestrator: ${task.context}` : ""),
      },
    ];

    let iteration = 0;
    let totalToolCalls = 0; // ← ՆՈՐ
    let finalOutput: Record<string, unknown> = {};

    try {
      while (iteration < MAX_ITER) {
        iteration++;

        console.log(chalk.gray(`  [iter:${iteration}] thinking...`));

        const response = await this.llm.chatWithTools(
          messages,
          this.getTools(),
        );

        // Done
        if (response.toolCalls.length === 0) {
          // Parse final answer as JSON
          try {
            const cleaned = response.content
              .replace(/```json\n?/g, "")
              .replace(/```\n?/g, "")
              .trim();
            finalOutput = JSON.parse(cleaned);
          } catch {
            finalOutput = { result: response.content };
          }
          break;
        }

        totalToolCalls += response.toolCalls.length;
        if (totalToolCalls >= MAX_TOOL_CALLS) {
          console.log(
            chalk.yellow(
              `  ⚠️ [${this.card.name}] Max tool calls reached — forcing final answer`,
            ),
          );
          messages.push({ role: "assistant", content: response.content });
          messages.push({
            role: "user",
            content:
              "You have called enough tools. NOW return your final JSON answer immediately. No more tool calls.",
          });

          const finalResponse = await this.llm.chatWithTools(messages, []);
          try {
            const cleaned = finalResponse.content
              .replace(/```json\n?/g, "")
              .replace(/```\n?/g, "")
              .trim();
            finalOutput = JSON.parse(cleaned);
          } catch {
            finalOutput = { result: finalResponse.content };
          }
          break;
        }

        // Execute tools
        messages.push({ role: "assistant", content: response.content });
        const results: string[] = [];

        for (const toolCall of response.toolCalls) {
          const { name, arguments: args } = toolCall.function;

          console.log(chalk.yellow(`  ↳ [${this.card.name}] tool: ${name}`));

          try {
            const result = await this.executeTool(name, args);
            results.push(`${name}: ${JSON.stringify(result)}`);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            results.push(`${name} ERROR: ${msg}`);
          }
        }

        messages.push({ role: "user", content: results.join("\n\n") });
      }

      this.logger.setStatus("completed");
      this.logger.endRun(JSON.stringify(finalOutput));

      return {
        taskId: task.taskId,
        agentId: this.card.id,
        success: true,
        output: finalOutput,
        durationMs: Date.now() - start,
        iterationsUsed: iteration,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.setStatus("failed", msg);
      this.logger.endRun();

      return {
        taskId: task.taskId,
        agentId: this.card.id,
        success: false,
        error: msg,
        durationMs: Date.now() - start,
        iterationsUsed: iteration,
      };
    }
  }
}
