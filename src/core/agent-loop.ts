import type { OllamaClient, OllamaTool, OllamaToolCall } from "./ollama-client.js";
import type { HallucinationGuard } from "../guards/hallucination.js";
import type { ReasoningLogger } from "../observability/reasoning-log.js";
import type { AgentConfig } from "./types.js";

// ═══════════════════════════════════════════════════
// AGENT LOOP — ամեն agent-ի ընդհանուր core-ը
// Սա extract ենք արել որ ցանկացած agent
// կարողանա reuse անել նույն loop-ը
// ═══════════════════════════════════════════════════

export interface LoopContext {
  tools: OllamaTool[];
  toolImplementations: Record<string, (input: Record<string, unknown>) => Promise<unknown>>;
  systemPrompt: string;
  config: AgentConfig;
}

export interface LoopResult {
  finalAnswer: string;
  iterations: number;
  success: boolean;
  failureReason?: string;
}

export type Message = {
  role: "system" | "user" | "assistant";
  content: string;
};

export class AgentLoop {
  constructor(
    private llm: OllamaClient,
    private guard: HallucinationGuard,
    private logger: ReasoningLogger
  ) {}

  async run(userTask: string, ctx: LoopContext): Promise<LoopResult> {
    const messages: Message[] = [
      { role: "system", content: ctx.systemPrompt },
      { role: "user", content: userTask },
    ];

    let iteration = 0;
    let finalAnswer = "";

    while (iteration < ctx.config.maxIterations) {
      iteration++;

      this.logger.log({
        iteration,
        type: "thought",
        content: `Iteration ${iteration}/${ctx.config.maxIterations}`,
      });

      // ── LLM Call ───────────────────────────────
      let response;
      try {
        response = await this.llm.chatWithTools(messages, ctx.tools);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { finalAnswer: msg, iterations: iteration, success: false, failureReason: msg };
      }

      // ── No tool calls = done ───────────────────
      if (!response.toolCalls || response.toolCalls.length === 0) {
        finalAnswer = response.content;
        this.logger.log({ iteration, type: "final_answer", content: finalAnswer });
        return { finalAnswer, iterations: iteration, success: true };
      }

      // ── Process tool calls ─────────────────────
      messages.push({ role: "assistant", content: response.content || "" });
      const toolResults: string[] = [];

      for (const toolCall of response.toolCalls) {
        const result = await this.executeToolCall(
          toolCall,
          ctx,
          iteration,
          messages
        );
        toolResults.push(result);
      }

      messages.push({ role: "user", content: toolResults.join("\n\n") });
    }

    // Max iterations reached
    return {
      finalAnswer: "Max iterations reached without completing task.",
      iterations: iteration,
      success: false,
      failureReason: "max_iterations_exceeded",
    };
  }

  // ─── Single tool execution ───────────────────────
  private async executeToolCall(
    toolCall: OllamaToolCall,
    ctx: LoopContext,
    iteration: number,
    messages: Message[]
  ): Promise<string> {
    const { name, arguments: args } = toolCall.function;
    const startMs = Date.now();

    // Hallucination check
    const halCheck = this.guard.check({
      toolName: name,
      toolArgs: args,
      conversationContext: messages.map((m) => m.content).join(" "),
    });

    this.logger.log({
      iteration,
      type: "tool_call",
      toolName: name,
      toolInput: args,
      hallucinationRisk: halCheck.risk,
      confidenceScore: 1 - halCheck.score,
      content: `Calling ${name}`,
    });

    if (halCheck.shouldBlock) {
      const reason = halCheck.reasons.join("; ");
      this.logger.log({
        iteration,
        type: "error",
        content: `HALLUCINATION BLOCKED [${name}]: ${reason}`,
      });
      return `Tool ${name} was blocked: ${reason}`;
    }

    // Execute
    try {
      const impl = ctx.toolImplementations[name];
      if (!impl) throw new Error(`No implementation for tool: ${name}`);

      const data = await impl(args);
      const execMs = Date.now() - startMs;

      this.logger.log({
        iteration,
        type: "tool_result",
        toolName: name,
        toolResult: { success: true, data, executionMs: execMs },
        content: JSON.stringify(data).slice(0, 300),
      });

      return `Tool ${name} result: ${JSON.stringify(data)}`;
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      const execMs = Date.now() - startMs;

      this.logger.log({
        iteration,
        type: "tool_result",
        toolName: name,
        toolResult: { success: false, error, executionMs: execMs },
        content: error,
      });

      return `Tool ${name} error: ${error}`;
    }
  }
}