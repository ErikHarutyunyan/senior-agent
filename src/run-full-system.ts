import chalk from "chalk";
import { RecruitingOrchestrator } from "./a2a/orchestrator.js";
import { BrowserAgent }           from "./browser/browser-agent.js";
import { AgentMonitor }           from "./observability/monitor.js";
import { resolve }                from "path";

// ═══════════════════════════════════════════════════
// FULL SYSTEM — A2A Pipeline + Browser Agent
//
// Flow:
// 1. Orchestrator → Research + Evaluate + Outreach
// 2. BrowserAgent → Auto-apply on job portal
// 3. Monitor      → Full metrics dashboard
// ═══════════════════════════════════════════════════

const monitor = new AgentMonitor();

function printSystemHeader(): void {
  console.log("\n" + chalk.bgWhite.black.bold(
    " 🚀 SENIOR AI ENGINEER — FULL RECRUITING SYSTEM "
  ));
  console.log(chalk.white("═".repeat(60)));
  console.log(chalk.gray("  Stack: Ollama + MCP + A2A + Browser Automation"));
  console.log(chalk.gray("  Model: qwen3-coder:30b (local, free)"));
  console.log(chalk.gray(`  Time:  ${new Date().toLocaleString()}`));
  console.log(chalk.white("═".repeat(60)) + "\n");
}

function printPhaseHeader(phase: string, title: string): void {
  console.log("\n" + chalk.bgBlue.white.bold(` ${phase} `) + " " + chalk.blue.bold(title));
  console.log(chalk.blue("─".repeat(60)));
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

// ─── MAIN ─────────────────────────────────────────
async function main(): Promise<void> {
  const systemStart = Date.now();
  printSystemHeader();

  // ══════════════════════════════════════════════
  // PHASE 1 — A2A Multi-Agent Pipeline
  // ══════════════════════════════════════════════
  printPhaseHeader("PHASE 1", "A2A Recruiting Pipeline (Research → Evaluate → Outreach)");

  const orchestrator = new RecruitingOrchestrator();

  const pipelineResult = await orchestrator.execute({
    job_title:       "Senior TypeScript Developer",
    location:        "Yerevan",
    min_experience:  5,
    required_skills: ["TypeScript", "Node.js", "Docker"],
    company:         "TechCorp Armenia",
  });

  // Print phase 1 result
  console.log("\n" + chalk.green.bold("  Phase 1 Results:"));
  console.log(chalk.gray("  ├─ Candidates found:    ") + chalk.cyan(pipelineResult.candidates_found));
  console.log(chalk.gray("  ├─ Qualified:           ") + chalk.cyan(pipelineResult.candidates_qualified));
  console.log(chalk.gray("  ├─ Emails sent:         ") + chalk.cyan(pipelineResult.emails_sent));
  console.log(chalk.gray("  └─ Top pick:            ") + chalk.yellow.bold(pipelineResult.top_pick ?? "N/A"));

  if (pipelineResult.candidates_found === 0) {
    console.log(chalk.red("\n  ❌ No candidates found — skipping browser phase"));
    return;
  }

  await sleep(1500);

  // ══════════════════════════════════════════════
  // PHASE 2 — Browser Agent Auto-Apply
  // ══════════════════════════════════════════════
  printPhaseHeader("PHASE 2", "Browser Agent — Auto-Apply on Job Portal");

  // Build applicant from top pick
  const topPickName  = pipelineResult.top_pick ?? "Aram Petrosyan";
  const topPickEmail = "aram.p@gmail.com"; // real system-ում pipeline-ից կգա

  console.log(chalk.cyan(`\n  Applying on behalf of: ${chalk.bold(topPickName)}`));
  console.log(chalk.cyan(`  Target portal:         ${chalk.bold("Local test form")}\n`));

  const browserAgent = new BrowserAgent();

  // Windows-compatible local file URL
  const formPath = resolve("test-form.html").replace(/\\/g, "/");
  const fileUrl  = `file:///${formPath}`;

  const browserResult = await browserAgent.applyToJob({
    jobUrl:   fileUrl,
    jobTitle: pipelineResult.job.job_title,
    applicant: {
      full_name:        topPickName,
      email:            topPickEmail,
      phone:            "+374 91 123456",
      years_experience: 6,
      current_role:     "Senior Frontend Developer",
      linkedin_url:     `https://linkedin.com/in/${topPickName.toLowerCase().replace(" ", "")}`,
      cover_letter:
        `Dear TechCorp Armenia team,\n\n` +
        `I am excited to apply for the ${pipelineResult.job.job_title} position. ` +
        `With ${6} years of experience in TypeScript, React, and Node.js, ` +
        `I am confident I would be a strong addition to your team.\n\n` +
        `Best regards,\n${topPickName}`,
    },
  });

  // ══════════════════════════════════════════════
  // PHASE 3 — Final System Report
  // ══════════════════════════════════════════════
  printPhaseHeader("PHASE 3", "System Report");

  const totalMs = Date.now() - systemStart;
  const mins    = Math.floor(totalMs / 60000);
  const secs    = Math.floor((totalMs % 60000) / 1000);

  console.log("\n" + chalk.bgGreen.black.bold(" ✅ FULL SYSTEM COMPLETE "));
  console.log(chalk.green("═".repeat(60)));

  console.log(chalk.white.bold("\n  📊 Pipeline Summary (A2A):"));
  console.log(`     Job:             ${chalk.cyan(pipelineResult.job.job_title)}`);
  console.log(`     Location:        ${chalk.cyan(pipelineResult.job.location ?? "Yerevan")}`);
  console.log(`     Candidates:      ${chalk.cyan(pipelineResult.candidates_found)} found, ${chalk.cyan(pipelineResult.candidates_qualified)} qualified`);
  console.log(`     Emails sent:     ${chalk.cyan(pipelineResult.emails_sent)}`);
  console.log(`     Top pick:        ${chalk.yellow.bold(pipelineResult.top_pick ?? "N/A")}`);

  console.log(chalk.white.bold("\n  🌐 Browser Agent Summary:"));
  console.log(`     Application:     ${browserResult.success ? chalk.green("✅ Submitted") : chalk.red("❌ Failed")}`);
  console.log(`     Steps taken:     ${chalk.cyan(browserResult.steps.length)}`);
  console.log(`     Screenshots:     ${chalk.cyan(browserResult.screenshots.length)} saved → ./screenshots/`);

  console.log(chalk.white.bold("\n  ⏱️  Stage Durations:"));
  for (const stage of pipelineResult.stages) {
    const icon = stage.success ? "✅" : "❌";
    const dur  = stage.duration_ms >= 1000
      ? `${(stage.duration_ms / 1000).toFixed(1)}s`
      : `${stage.duration_ms}ms`;
    console.log(`     ${icon} ${stage.stage.padEnd(14)} ${stage.agent.padEnd(22)} ${chalk.cyan(dur)}`);
  }

  console.log(chalk.white.bold("\n  🕐 Total Duration:"));
  console.log(`     ${chalk.yellow.bold(`${mins}m ${secs}s`)}`);

  console.log(chalk.white.bold("\n  🧠 What this system demonstrated:"));
  [
    "MCP — tools as separate services",
    "A2A — 3 specialized agents collaborating",
    "Hallucination guard — blocking bad tool calls",
    "Deterministic control — temperature=0",
    "Reasoning logger — every step tracked",
    "Browser automation — real form submission",
    "Monitoring — metrics + alerts",
  ].forEach(item => {
    console.log(`     ${chalk.green("✓")} ${item}`);
  });

  console.log("\n" + chalk.green("═".repeat(60)));
}

// ─── Run ──────────────────────────────────────────
main().catch(err => {
  console.error(chalk.red("\n💥 System error:"), err);
  process.exit(1);
});