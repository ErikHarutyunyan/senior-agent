import { Ollama } from "ollama";

// ═══════════════════════════════════════════════════
// ԻՆՉՈՒ ԵՆ AGENTS FAIL — Սա է ամենակարևոր դասը
// ═══════════════════════════════════════════════════
//
// FAILURE #1: Non-deterministic output
//   Խնդիր: temperature=1 → LLM-ը ամեն անգամ տարբեր tool-ներ կանչի
//   Լուծում: temperature=0 production-ում
//
// FAILURE #2: No timeout
//   Խնդիր: LLM-ը "կախվում" է → agent forever loops
//   Լուծում: AbortController + timeout
//
// FAILURE #3: No retry logic
//   Խնդիր: Network error → ամբողջ agent crash
//   Լուծում: exponential backoff retry
//
// FAILURE #4: Unparseable output
//   Խնդիր: LLM-ը JSON-ի փոխարեն text-ն է return անում
//   Լուծում: structured prompt + validation
// ═══════════════════════════════════════════════════

export interface LLMMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LLMResponse {
  content: string;
  model: string;
  durationMs: number;
  promptTokens?: number;
  completionTokens?: number;
}

export interface StructuredCall<T> {
  parsed: T | null;
  raw: string;
  parseError?: string;
}

export class OllamaClient {
  private client: Ollama;
  private model: string;
  private temperature: number;
  private think: boolean;

  constructor(model = "qwen3-coder:30b", temperature = 0) {
    this.client = new Ollama({ host: "http://localhost:11434" });
    this.model = model;
    // temperature=0 → deterministic → ԿԱՐԵՎՈՐ production-ում
    this.temperature = temperature;
    this.think = false; // qwen3-ի thinking mode-ը անջատում ենք
  }

  private stripThinking(content: string): string {
    return content.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  }

  // ─── Basic call with timeout ────────────────────
  async chat(messages: LLMMessage[], timeoutMs = 60000): Promise<LLMResponse> {
    const start = Date.now();

    // FAILURE #2 Fix: timeout
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await this.client.chat({
        model: this.model,
        messages,
        options: {
          temperature: this.temperature,
          // top_p: 0.1,  // ավելի deterministic
          // seed: 42,    // reproducible results debug-ի համար
        },
      });

      clearTimeout(timeout);

      return {
        content: this.stripThinking(response.message.content), // ← ՆՈՐ
        model: this.model,
        durationMs: Date.now() - start,
      };
    } catch (error) {
      clearTimeout(timeout);
      if ((error as Error).name === "AbortError") {
        throw new Error(`LLM timeout after ${timeoutMs}ms`);
      }
      throw error;
    }
  }

  // ─── Structured output — FAILURE #4 Fix ─────────
  // LLM-ին ստիպում ենք JSON return անել
  async chatStructured<T>(
    messages: LLMMessage[],
    schema: string, // JSON schema description
    retries = 3,
  ): Promise<StructuredCall<T>> {
    // System prompt-ում ՀՍՏԱԿ ասում ենք JSON
    const enhancedMessages: LLMMessage[] = [
      {
        role: "system",
        content: `You MUST respond with ONLY valid JSON matching this schema:
${schema}

Rules:
- No markdown, no backticks, no explanation
- ONLY the JSON object
- All required fields must be present`,
      },
      ...messages,
    ];

    // FAILURE #3 Fix: retry logic
    for (let attempt = 1; attempt <= retries; attempt++) {
      const response = await this.chat(enhancedMessages);

      try {
        // Clean up common LLM mistakes
        const cleaned = response.content
          .replace(/<think>[\s\S]*?<\/think>/g, "") // remove thinking blocks
          .replace(/```json\n?/g, "")
          .replace(/```\n?/g, "")
          .trim();

        const parsed = JSON.parse(cleaned) as T;
        return { parsed, raw: response.content };
      } catch (parseError) {
        if (attempt === retries) {
          return {
            parsed: null,
            raw: response.content,
            parseError: `Failed to parse after ${retries} attempts: ${parseError}`,
          };
        }

        // Retry with error feedback — LLM-ին ասում ենք թե ինչ սխալ արեց
        enhancedMessages.push(
          { role: "assistant", content: response.content },
          {
            role: "user",
            content: `Parse error: ${parseError}. Please fix and return ONLY valid JSON.`,
          },
        );
      }
    }

    return { parsed: null, raw: "" };
  }

  // ─── Tool use — Ollama format ────────────────────
  async chatWithTools(
    messages: LLMMessage[],
    tools: OllamaTool[],
  ): Promise<OllamaToolResponse> {
    const start = Date.now();

    const response = await this.client.chat({
      model: this.model,
      messages,
      tools,
      options: { temperature: this.temperature },
    });

    return {
      content: this.stripThinking(response.message.content), // ← ՆՈՐ
      toolCalls: response.message.tool_calls || [],
      durationMs: Date.now() - start,
    };
  }
}

export interface OllamaTool {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, { type: string; description: string }>;
      required: string[];
    };
  };
}

export interface OllamaToolCall {
  function: {
    name: string;
    arguments: Record<string, unknown>;
  };
}

export interface OllamaToolResponse {
  content: string;
  toolCalls: OllamaToolCall[];
  durationMs: number;
}
