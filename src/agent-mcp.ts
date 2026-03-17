import { OllamaClient } from "./core/ollama-client.js";
import { HallucinationGuard } from "./guards/hallucination.js";
import { ReasoningLogger } from "./observability/reasoning-log.js";
import { AgentMonitor } from "./observability/monitor.js";
import { AgentLoop } from "./core/agent-loop.js";
import { MCPClient } from "./mcp/client/mcp-client.js";
import type { OllamaTool } from "./core/ollama-client.js";
import type { AgentConfig } from "./core/types.js";
import { fileURLToPath } from "url";
import { join, dirname } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));

const CONFIG: AgentConfig = {
  model: "qwen3-coder:30b",   // քո model-ը
  temperature: 0,
  maxIterations: 10,
  timeoutMs: 60000,           // 30b model-ը դանդաղ — ավելի շատ ժամ
  retryAttempts: 3,
};

export class MCPRecruitingAgent {
  private llm: OllamaClient;
  private guard: HallucinationGuard;
  private logger: ReasoningLogger;
  private monitor: AgentMonitor;
  private loop: AgentLoop;
  private mcp: MCPClient;

  constructor() {
    this.llm = new OllamaClient(CONFIG.model, CONFIG.temperature);
    this.guard = new HallucinationGuard();
    this.logger = new ReasoningLogger();
    this.monitor = new AgentMonitor();
    this.loop = new AgentLoop(this.llm, this.guard, this.logger);
    this.mcp = new MCPClient();
  }

  async start(): Promise<void> {
    // Connect to MCP server
    const serverPath = join(__dirname, "mcp/server/recruiting-server.ts");
    await this.mcp.connect(serverPath);

    // ── Auto-discover tools from MCP server ─────────
    // Սա MCP-ի magic-ն է — agent-ը ինքն է հայտնաբերում tools
    const mcpTools = await this.mcp.listTools();

    console.log(
      `[Agent] Discovered ${mcpTools.length} tools from MCP server:`,
      mcpTools.map((t) => t.name)
    );
  }

  async run(task: string): Promise<string> {
    // ── Convert MCP tools → Ollama format ────────────
    const mcpTools = await this.mcp.listTools();

    const ollamaTools: OllamaTool[] = mcpTools.map((t) => ({
      type: "function" as const,
      function: {
        name: t.name,
        description: t.description,
        parameters: t.inputSchema as OllamaTool["function"]["parameters"],
      },
    }));

    // ── Tool implementations → delegate to MCP ────────
    // Այստեղ է հիմնական տարբերությունը — hardcoded functions-ի փոխարեն
    // ամեն tool call-ը forwarding է MCP server-ին
    const toolImplementations: Record<string, (input: Record<string, unknown>) => Promise<unknown>> = {};

    for (const tool of mcpTools) {
      toolImplementations[tool.name] = async (input) => {
        const result = await this.mcp.callTool(tool.name, input);
        return JSON.parse(result);
      };
    }

    const run = this.logger.startRun(task);
    this.logger.setStatus("thinking");
    this.guard.reset();

    const result = await this.loop.run(task, {
      tools: ollamaTools,
      toolImplementations,
      systemPrompt: `You are an expert recruiting agent.
Workflow: search → score → email (only score>=7) → log to ATS.
Always search first. Never assume candidates exist.`,
      config: CONFIG,
    });

    this.logger.setStatus(result.success ? "completed" : "failed", result.failureReason);
    const completedRun = this.logger.endRun(result.finalAnswer);
    this.monitor.recordRun(completedRun);

    return result.finalAnswer;
  }

  async stop(): Promise<void> {
    await this.mcp.disconnect();
  }

  showMonitoring(): void {
    this.monitor.displayDashboard();
  }
}

// ─── Run ─────────────────────────────────────────
const agent = new MCPRecruitingAgent();

try {
  await agent.start();

  await agent.run(
    "Find Senior TypeScript developers in Yerevan with 5+ years experience. " +
    "Score each one, email the best candidates, and log everyone to ATS."
  );

  agent.showMonitoring();
} finally {
  await agent.stop();
}