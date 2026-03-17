import chalk from "chalk";
import { ResearcherAgent } from "./agents/researcher.js";
import { EvaluatorAgent } from "./agents/evaluator.js";
import { OutreachAgent } from "./agents/outreach.js";
import { AgentMonitor } from "../observability/monitor.js";
import type { AgentResult } from "./base-agent.js";
import { randomUUID } from "crypto";

// ═══════════════════════════════════════════════════
// ORCHESTRATOR — A2A-ի գլխավոր pattern
//
// Orchestrator-ը ԻՆՔԸ agent չէ։
// Նա workflow engine-ն է.
// 1. Task-ը բաժանում է sub-tasks
// 2. Routing — ո՞ր agent-ին ուղարկի
// 3. Context passing — agents-ը share են անում data
// 4. Error recovery — մի agent fail → retry կամ skip
// 5. Result aggregation — բոլոր outputs-ը merge
// ═══════════════════════════════════════════════════

export interface RecruitingJob {
  job_title: string;
  location?: string;
  min_experience?: number;
  required_skills?: string[];
  company?: string;
}

export interface RecruitingResult {
  job: RecruitingJob;
  candidates_found: number;
  candidates_qualified: number;
  emails_sent: number;
  ats_logged: number;
  top_pick?: string;
  pipeline_duration_ms: number;
  stages: Array<{
    stage: string;
    agent: string;
    success: boolean;
    duration_ms: number;
  }>;
}

export class RecruitingOrchestrator {
  private researcher: ResearcherAgent;
  private evaluator: EvaluatorAgent;
  private outreach: OutreachAgent;
  private monitor: AgentMonitor;

  constructor() {
    this.researcher = new ResearcherAgent();
    this.evaluator = new EvaluatorAgent();
    this.outreach = new OutreachAgent();
    this.monitor = new AgentMonitor();
  }

  async execute(job: RecruitingJob): Promise<RecruitingResult> {
    const pipelineStart = Date.now();
    const runId = randomUUID().slice(0, 8);

    this.printPipelineHeader(job, runId);

    const stages: RecruitingResult["stages"] = [];
    let candidates: unknown[] = [];
    let qualified: unknown[] = [];
    let topPick: string | undefined;

    // ══════════════════════════════════════════
    // STAGE 1: Research
    // ══════════════════════════════════════════
    this.printStage("STAGE 1", "🔍 ResearcherAgent — Finding candidates");

    const researchResult = await this.researcher.run({
      taskId: `${runId}-research`,
      input: {
        job_title: job.job_title,
        location: job.location ?? "Yerevan",
        min_experience: job.min_experience ?? 3,
        required_skills: job.required_skills ?? [],
      },
    });

    stages.push({
      stage: "research",
      agent: "ResearcherAgent",
      success: researchResult.success,
      duration_ms: researchResult.durationMs,
    });

    if (!researchResult.success) {
      console.log(chalk.red("❌ Research failed — aborting pipeline"));
      return this.buildResult(job, stages, pipelineStart, 0, 0, 0, 0);
    }

    // Extract candidates from researcher output
    candidates = this.extractArray(researchResult, "candidates");
    console.log(chalk.green(`  ✓ Found ${candidates.length} candidates`));

    // ══════════════════════════════════════════
    // STAGE 2: Evaluation
    // ══════════════════════════════════════════
    this.printStage("STAGE 2", "📊 EvaluatorAgent — Scoring candidates");

    const requirements = [
      job.job_title,
      ...(job.required_skills ?? []),
      `${job.min_experience ?? 3}+ years experience`,
    ].join(", ");

    // Context passing — researcher-ի data → evaluator
    const evalResult = await this.evaluator.run({
      taskId: `${runId}-eval`,
      input: {
        candidates,
        job_requirements: requirements,
        min_score: 7,
      },
      context: `These ${candidates.length} candidates were found by ResearcherAgent for the role: ${job.job_title}`,
    });

    stages.push({
      stage: "evaluation",
      agent: "EvaluatorAgent",
      success: evalResult.success,
      duration_ms: evalResult.durationMs,
    });

    if (!evalResult.success) {
      // Graceful degradation — evaluation fail → send all
      console.log(
        chalk.yellow("⚠️ Evaluation failed — proceeding with all candidates"),
      );
      qualified = candidates;
    } else {
      qualified = this.extractArray(evalResult, "qualified");
      topPick = this.extractTopPick(evalResult);

      // ← ՆՈՐ — եթե parse fail եղավ, candidates-ից extract արա
      if (qualified.length === 0 && candidates.length > 0) {
        console.log(
          chalk.yellow(
            "⚠️ Could not parse qualified list — using all candidates",
          ),
        );
        qualified = candidates;
      }
      console.log(
        chalk.green(`  ✓ Qualified: ${qualified.length}/${candidates.length}`) +
          (topPick ? chalk.cyan(` | Top pick: ${topPick}`) : ""),
      );
    }

    if (qualified.length === 0) {
      console.log(
        chalk.yellow("⚠️ No qualified candidates — skipping outreach"),
      );
      return this.buildResult(
        job,
        stages,
        pipelineStart,
        candidates.length,
        0,
        0,
        0,
        topPick,
      );
    }

    // ══════════════════════════════════════════
    // STAGE 3: Outreach
    // ══════════════════════════════════════════
    this.printStage("STAGE 3", "📧 OutreachAgent — Contacting candidates");

    const outreachResult = await this.outreach.run({
      taskId: `${runId}-outreach`,
      input: {
        candidates: qualified,
        job_title: job.job_title,
        company: job.company ?? "Our Company",
      },
      context: `EvaluatorAgent pre-screened these ${qualified.length} candidates as qualified.`,
    });

    stages.push({
      stage: "outreach",
      agent: "OutreachAgent",
      success: outreachResult.success,
      duration_ms: outreachResult.durationMs,
    });

    const emailsSent = outreachResult.success
      ? ((outreachResult.output?.emails_sent as number) ?? 0)
      : 0;

    console.log(chalk.green(`  ✓ Emails sent: ${emailsSent}`));

    const result = this.buildResult(
      job,
      stages,
      pipelineStart,
      candidates.length,
      qualified.length,
      emailsSent,
      emailsSent,
      topPick,
    );

    this.printPipelineSummary(result);
    return result;
  }

  // ─── Helpers ─────────────────────────────────
  private extractArray(result: AgentResult, key: string): unknown[] {
    if (!result.output) return [];
    const val = result.output[key];
    return Array.isArray(val) ? val : [];
  }

  private extractTopPick(result: AgentResult): string | undefined {
    const tp = result.output?.top_pick;
    if (!tp || typeof tp !== "object") return undefined;
    return (tp as Record<string, unknown>).name as string;
  }

  private buildResult(
    job: RecruitingJob,
    stages: RecruitingResult["stages"],
    startMs: number,
    found: number,
    qualified: number,
    emails: number,
    ats: number,
    topPick?: string,
  ): RecruitingResult {
    return {
      job,
      candidates_found: found,
      candidates_qualified: qualified,
      emails_sent: emails,
      ats_logged: ats,
      top_pick: topPick,
      pipeline_duration_ms: Date.now() - startMs,
      stages,
    };
  }

  private printPipelineHeader(job: RecruitingJob, runId: string): void {
    console.log(
      "\n" + chalk.bgMagenta.white.bold(" 🚀 A2A RECRUITING PIPELINE "),
    );
    console.log(chalk.magenta("═".repeat(60)));
    console.log(chalk.white(`Run ID:   ${runId}`));
    console.log(chalk.white(`Role:     ${job.job_title}`));
    console.log(chalk.white(`Location: ${job.location ?? "Yerevan"}`));
    console.log(chalk.magenta("═".repeat(60)));
  }

  private printStage(label: string, title: string): void {
    console.log(
      `\n${chalk.bgYellow.black(` ${label} `)} ${chalk.yellow(title)}`,
    );
  }

  private printPipelineSummary(r: RecruitingResult): void {
    const totalMs = r.pipeline_duration_ms;
    console.log("\n" + chalk.bgGreen.black(" ✅ PIPELINE COMPLETE "));
    console.log(chalk.green("═".repeat(60)));
    console.log(`  Candidates found:     ${chalk.cyan(r.candidates_found)}`);
    console.log(
      `  Qualified:            ${chalk.cyan(r.candidates_qualified)}`,
    );
    console.log(`  Emails sent:          ${chalk.cyan(r.emails_sent)}`);
    console.log(`  Total duration:       ${chalk.cyan(totalMs)}ms`);
    if (r.top_pick) {
      console.log(`  🏆 Top pick:          ${chalk.yellow.bold(r.top_pick)}`);
    }
    console.log();
    console.log(chalk.white.bold("  Stage breakdown:"));
    for (const s of r.stages) {
      const icon = s.success ? "✅" : "❌";
      console.log(
        `  ${icon} ${s.stage.padEnd(12)} ${s.agent.padEnd(20)} ${s.duration_ms}ms`,
      );
    }
    console.log(chalk.green("═".repeat(60)));
  }
}
