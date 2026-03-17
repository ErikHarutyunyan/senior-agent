import { OllamaClient, type OllamaTool } from "./core/ollama-client.js";
import { HallucinationGuard } from "./guards/hallucination.js";
import { ReasoningLogger } from "./observability/reasoning-log.js";
import { AgentMonitor } from "./observability/monitor.js";
import type { AgentConfig } from "./core/types.js";

// ─── agent.ts-ում ավելացրու import ──────────────────
import { AgentLoop } from "./core/agent-loop.js";

// ═══════════════════════════════════════════════════
// PRODUCTION RECRUITING AGENT
// Demonstrates all failure modes + fixes
// ═══════════════════════════════════════════════════

const CONFIG: AgentConfig = {
  model: "qwen3-coder:30b",
  temperature: 0, // DETERMINISTIC — critical
  maxIterations: 8, // prevent infinite loops
  timeoutMs: 30000,
  retryAttempts: 3,
};

// ─── Tools Definition ─────────────────────────────
const OLLAMA_TOOLS: OllamaTool[] = [
  {
    type: "function",
    function: {
      name: "search_candidates",
      description:
        "Search for job candidates by title and location. Returns list of candidates with contact info.",
      parameters: {
        type: "object",
        properties: {
          job_title: { type: "string", description: "Job title to search for" },
          location: { type: "string", description: "City or country" },
          min_experience: {
            type: "string",
            description: "Minimum years of experience",
          },
        },
        required: ["job_title"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_github",
      description:
        "Check a candidate's GitHub profile for activity and skills.",
      parameters: {
        type: "object",
        properties: {
          username: { type: "string", description: "GitHub username" },
        },
        required: ["username"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "score_candidate",
      description:
        "Score a candidate 1-10 based on their profile vs job requirements.",
      parameters: {
        type: "object",
        properties: {
          candidate_name: {
            type: "string",
            description: "Candidate full name",
          },
          skills: { type: "string", description: "Comma-separated skills" },
          job_requirements: { type: "string", description: "What we need" },
        },
        required: ["candidate_name", "skills", "job_requirements"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "send_outreach_email",
      description: "Send a personalized job outreach email to a candidate.",
      parameters: {
        type: "object",
        properties: {
          to_email: { type: "string", description: "Recipient email address" },
          candidate_name: { type: "string", description: "Candidate's name" },
          job_title: {
            type: "string",
            description: "Job title we're offering",
          },
          personalized_message: {
            type: "string",
            description: "Custom message based on their profile",
          },
        },
        required: [
          "to_email",
          "candidate_name",
          "job_title",
          "personalized_message",
        ],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "log_to_ats",
      description:
        "Log candidate to ATS (Applicant Tracking System). Call after emailing.",
      parameters: {
        type: "object",
        properties: {
          candidate_name: { type: "string", description: "Candidate name" },
          status: {
            type: "string",
            description: "One of: contacted, interviewing, rejected, hired",
          },
          notes: { type: "string", description: "Recruiter notes" },
        },
        required: ["candidate_name", "status"],
      },
    },
  },
];

// ─── Tool Implementations ──────────────────────────
type ToolInput = Record<string, unknown>;

const TOOL_IMPLEMENTATIONS: Record<
  string,
  (input: ToolInput) => Promise<unknown>
> = {
  search_candidates: async (input) => {
    await sleep(500); // simulate API call
    return {
      candidates: [
        {
          name: "Aram Petrosyan",
          email: "aram.p@gmail.com",
          github: "arampetrosyan",
          skills: ["TypeScript", "React", "Node.js", "Docker"],
          experience_years: 6,
          location: input.location ?? "Yerevan",
        },
        {
          name: "Nare Hovhannisyan",
          email: "nare.h@mail.ru",
          github: "narehovh",
          skills: ["Python", "FastAPI", "PostgreSQL", "Redis"],
          experience_years: 4,
          location: input.location ?? "Yerevan",
        },
        {
          name: "Vahram Mkrtchyan",
          email: "vahram.m@gmail.com",
          github: "vahramm",
          skills: ["TypeScript", "NestJS", "GraphQL", "AWS"],
          experience_years: 7,
          location: input.location ?? "Yerevan",
        },
      ],
    };
  },

  check_github: async (input) => {
    await sleep(300);
    const mockData: Record<string, unknown> = {
      arampetrosyan: {
        repos: 42,
        stars: 156,
        top_languages: ["TypeScript", "JavaScript"],
        last_active: "2 days ago",
      },
      narehovh: {
        repos: 28,
        stars: 89,
        top_languages: ["Python", "Shell"],
        last_active: "1 week ago",
      },
      vahramm: {
        repos: 67,
        stars: 312,
        top_languages: ["TypeScript", "Go"],
        last_active: "yesterday",
      },
    };
    return mockData[input.username as string] ?? { error: "Profile not found" };
  },

  score_candidate: async (input) => {
    await sleep(200);
    // Simple scoring logic
    const skills = (input.skills as string).toLowerCase();
    const requirements = (input.job_requirements as string).toLowerCase();
    const reqWords = requirements.split(/[\s,]+/);
    const matches = reqWords.filter((w) => w.length > 2 && skills.includes(w));
    const score = Math.min(
      10,
      Math.round(3 + (matches.length / reqWords.length) * 7),
    );
    return {
      score,
      matched_skills: matches,
      recommendation: score >= 7 ? "Proceed" : "Skip",
    };
  },

  send_outreach_email: async (input) => {
    await sleep(400);
    console.log(
      `\n📧 [EMAIL SENT] To: ${input.to_email} | Subject: ${input.job_title} opportunity`,
    );
    return {
      success: true,
      message_id: `msg_${Date.now()}`,
      sent_at: new Date().toISOString(),
    };
  },

  log_to_ats: async (input) => {
    await sleep(100);
    console.log(`\n📋 [ATS LOG] ${input.candidate_name} → ${input.status}`);
    return { success: true, ats_id: `ats_${Date.now()}` };
  },
};

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── Main Agent Class ──────────────────────────────
export class RecruitingAgent {
  private llm: OllamaClient;
  private guard: HallucinationGuard;
  private logger: ReasoningLogger;
  private monitor: AgentMonitor;
  private loop: AgentLoop; // ← ավելացրու

  constructor() {
    this.llm = new OllamaClient(CONFIG.model, CONFIG.temperature);
    this.guard = new HallucinationGuard();
    this.logger = new ReasoningLogger();
    this.monitor = new AgentMonitor();
    this.loop = new AgentLoop(this.llm, this.guard, this.logger); // ← ավելացրու
  }

  async run(task: string): Promise<string> {
    const run = this.logger.startRun(task);
    this.logger.setStatus("thinking");
    this.guard.reset();

    const systemPrompt = `You are an expert recruiting agent. Your job is to find, evaluate, and contact candidates.
      WORKFLOW (follow this order):
      1. search_candidates — find relevant candidates
      2. check_github — verify their technical activity  
      3. score_candidate — rate each candidate objectively
      4. send_outreach_email — ONLY email candidates with score >= 7
      5. log_to_ats — log every candidate you emailed

      RULES:
      - Always search first, never assume candidates exist
      - Check GitHub for EVERY candidate found
      - Only contact high-scoring candidates (>=7/10)
      - Be specific and data-driven in your reasoning
    `;

    // const messages = [
    //   { role: "system" as const, content: systemPrompt },
    //   { role: "user" as const, content: task },
    // ];

    // let iteration = 0;
    // let finalAnswer = "";

    // try {
    //   while (iteration < CONFIG.maxIterations) {
    //     iteration++;

    //     this.logger.log({
    //       iteration,
    //       type: "thought",
    //       content: `Iteration ${iteration}/${CONFIG.maxIterations} — calling LLM...`,
    //     });

    //     const response = await this.llm.chatWithTools(messages, OLLAMA_TOOLS);

    //     // No tool calls = final answer
    //     if (response.toolCalls.length === 0) {
    //       finalAnswer = response.content;
    //       this.logger.log({
    //         iteration,
    //         type: "final_answer",
    //         content: finalAnswer,
    //       });
    //       break;
    //     }

    //     // Process tool calls
    //     messages.push({ role: "assistant", content: response.content });
    //     const toolResultParts: string[] = [];

    //     for (const toolCall of response.toolCalls) {
    //       const { name, arguments: args } = toolCall.function;
    //       const startMs = Date.now();

    //       // ── Hallucination check ──
    //       const halCheck = this.guard.check({
    //         toolName: name,
    //         toolArgs: args,
    //         conversationContext: messages.map((m) => m.content).join(" "),
    //       });

    //       this.logger.log({
    //         iteration,
    //         type: "tool_call",
    //         toolName: name,
    //         toolInput: args,
    //         hallucinationRisk: halCheck.risk,
    //         confidenceScore: 1 - halCheck.score,
    //       });

    //       if (halCheck.shouldBlock) {
    //         this.logger.setStatus("hallucination_detected");
    //         const result = `BLOCKED: ${halCheck.reasons.join("; ")}`;
    //         toolResultParts.push(`Tool ${name}: ${result}`);
    //         continue;
    //       }

    //       // ── Execute tool ──
    //       try {
    //         const impl = TOOL_IMPLEMENTATIONS[name];
    //         if (!impl) throw new Error(`Unknown tool: ${name}`);

    //         const data = await impl(args);
    //         const execMs = Date.now() - startMs;

    //         this.logger.log({
    //           iteration,
    //           type: "tool_result",
    //           toolName: name,
    //           toolResult: { success: true, data, executionMs: execMs },
    //           content: JSON.stringify(data).slice(0, 200),
    //         });

    //         toolResultParts.push(
    //           `Tool ${name} result: ${JSON.stringify(data)}`,
    //         );
    //       } catch (err) {
    //         const error = err instanceof Error ? err.message : String(err);

    //         this.logger.log({
    //           iteration,
    //           type: "tool_result",
    //           toolName: name,
    //           toolResult: {
    //             success: false,
    //             error,
    //             executionMs: Date.now() - startMs,
    //           },
    //           content: error,
    //         });

    //         toolResultParts.push(`Tool ${name} error: ${error}`);
    //       }
    //     }

    //     messages.push({
    //       role: "user",
    //       content: toolResultParts.join("\n\n"),
    //     });
    //   }

    //   if (iteration >= CONFIG.maxIterations && !finalAnswer) {
    //     finalAnswer = "Agent reached max iterations without completing task.";
    //     this.logger.setStatus("failed", "max_iterations_exceeded");
    //   } else {
    //     this.logger.setStatus("completed");
    //   }
    // } catch (error) {
    //   const msg = error instanceof Error ? error.message : String(error);
    //   this.logger.setStatus("failed", msg);
    //   this.logger.log({ iteration, type: "error", content: msg });
    //   finalAnswer = `Agent failed: ${msg}`;
    // }

    const result = await this.loop.run(task, {
      // ← ամբողջ while loop-ը փոխարինիր սով
      tools: OLLAMA_TOOLS,
      toolImplementations: TOOL_IMPLEMENTATIONS,
      systemPrompt: systemPrompt, // նույն system prompt-ը
      config: CONFIG,
    });

    this.logger.setStatus(
      result.success ? "completed" : "failed",
      result.failureReason,
    );

    this.logger.setStatus(
      result.success ? "completed" : "failed",
      result.failureReason,
    );
    const completedRun = this.logger.endRun(result.finalAnswer);
    this.monitor.recordRun(completedRun);

    return result.finalAnswer;
  }

  showMonitoring(): void {
    this.monitor.displayDashboard();
  }
}

// ─── Run it ───────────────────────────────────────
const agent = new RecruitingAgent();

// Test 1: Normal run
await agent.run(
  "Find Senior TypeScript developers in Yerevan with 5+ years of experience. " +
    "Evaluate each one, and send personalized job offers to the best candidates. " +
    "Log everyone to ATS.",
);

// Test 2: Run again to see monitoring data accumulate
await agent.run(
  "Find Python backend developers and screen them for our ML platform role.",
);

// Show dashboard after all runs
agent.showMonitoring();
