// ═══════════════════════════════════════════════════
// Ամեն ինչ strongly typed — Senior engineer-ի կանոն
// ═══════════════════════════════════════════════════

export interface AgentConfig {
  model: string;
  temperature: number;      // 0 = deterministic, 1 = creative
  maxIterations: number;    // infinite loop-ից պաշտպանություն
  timeoutMs: number;        // hung agent-ից պաշտպանություն
  retryAttempts: number;    // failure recovery
}

export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, ToolParameter>;
  required: string[];
  execute: (input: Record<string, unknown>) => Promise<ToolResult>;
}

export interface ToolParameter {
  type: "string" | "number" | "boolean" | "array" | "object";
  description: string;
  enum?: string[];
}

export interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
  executionMs: number;  // performance tracking
}

// ─── Agent-ի կյանքի ցիկլ ───────────────────────────
export type AgentStatus =
  | "idle"
  | "thinking"
  | "tool_calling"
  | "retrying"
  | "completed"
  | "failed"
  | "hallucination_detected"
  | "timeout";

// ─── Reasoning-ի logging ───────────────────────────
export interface ReasoningStep {
  id: string;
  timestamp: Date;
  iteration: number;
  type: "thought" | "tool_call" | "tool_result" | "final_answer" | "error";
  content: string;
  toolName?: string;
  toolInput?: Record<string, unknown>;
  toolResult?: ToolResult;
  durationMs?: number;
  confidenceScore?: number;    // hallucination guard
  hallucinationRisk?: "low" | "medium" | "high";
}

export interface AgentRun {
  runId: string;
  startTime: Date;
  endTime?: Date;
  status: AgentStatus;
  userMessage: string;
  steps: ReasoningStep[];
  finalAnswer?: string;
  totalTokensUsed?: number;
  failureReason?: string;
}

// ─── Monitoring ────────────────────────────────────
export interface AgentMetrics {
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  hallucinationsCaught: number;
  avgIterationsPerRun: number;
  avgDurationMs: number;
  toolCallCounts: Record<string, number>;
  failureReasons: Record<string, number>;
}