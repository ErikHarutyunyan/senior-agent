import { BaseAgent } from "../base-agent.js";
import { EVALUATOR_CARD } from "../agent-card.js";
import type { OllamaTool } from "../../core/ollama-client.js";
import type { AgentCard } from "../agent-card.js";
import type { AgentTask, AgentResult } from "../base-agent.js";
import chalk from "chalk";

// ═══════════════════════════════════════════════════
// EVALUATOR — Tool calling-ի փոխարեն structured output
//
// LESSON: Ոչ բոլոր tasks-ն են tool calling-ի կարիք ունենում։
// Scoring-ը pure reasoning task է — LLM-ը data-ն ԱՐԴԵՆ ունի։
// Tool calling-ը պետք է ONLY external actions-ի համար։
// ═══════════════════════════════════════════════════

interface ScoredCandidate {
  name: string;
  email: string;
  score: number;
  skills: string[];
  reason: string;
}

interface EvalOutput {
  qualified: ScoredCandidate[];
  rejected: ScoredCandidate[];
  top_pick: { name: string; email: string; score: number };
}

export class EvaluatorAgent extends BaseAgent {
  card: AgentCard = EVALUATOR_CARD;

  // Override run — no tool loop needed
  override async run(task: AgentTask): Promise<AgentResult> {
    const start = Date.now();

    console.log(
      chalk.bgCyan.black(` 🤖 ${this.card.name} `) +
      chalk.cyan(` starting task: ${task.taskId}`)
    );

    const candidates = task.input.candidates as Array<{
      name: string;
      email: string;
      skills: string[];
      experience_years: number;
    }>;

    const requirements = task.input.job_requirements as string;
    const minScore = (task.input.min_score as number) ?? 7;

    // Score locally — no LLM loop needed
    const scored = candidates.map((c) => {
      const skillStr  = c.skills.join(", ").toLowerCase();
      const reqWords  = requirements.toLowerCase().split(/[\s,]+/).filter(w => w.length > 2);
      const matches   = reqWords.filter(w => skillStr.includes(w));
      const skillPct  = matches.length / Math.max(reqWords.length, 1);
      const expBonus  = c.experience_years >= 5 ? 2 : c.experience_years >= 3 ? 1 : 0;
      const score     = Math.min(10, Math.max(1, Math.round(skillPct * 8) + expBonus));

      console.log(chalk.yellow(`  ↳ [${this.card.name}] scored: ${c.name} → ${score}/10`));

      return {
        name:   c.name,
        email:  c.email,
        score,
        skills: c.skills,
        reason: score < minScore
          ? `Score ${score} below threshold ${minScore}`
          : `Matched skills: ${matches.join(", ")}`,
      } as ScoredCandidate;
    });

    const qualified = scored.filter(c => c.score >= minScore);
    const rejected  = scored.filter(c => c.score <  minScore);
    const top_pick  = [...scored].sort((a, b) => b.score - a.score)[0];

    const output: EvalOutput = {
      qualified,
      rejected,
      top_pick: { name: top_pick.name, email: top_pick.email, score: top_pick.score },
    };

    return {
      taskId:         task.taskId,
      agentId:        this.card.id,
      success:        true,
      output:         output as unknown as Record<string, unknown>,
      durationMs:     Date.now() - start,
      iterationsUsed: 1,
    };
  }

  // BaseAgent requires these — unused here
  protected getTools(): OllamaTool[] { return []; }
  protected async executeTool(): Promise<unknown> { return {}; }
  protected getSystemPrompt(): string { return ""; }
}