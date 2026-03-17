import chalk from "chalk";
import type { AgentRun, AgentMetrics } from "../core/types.js";

// ═══════════════════════════════════════════════════
// REAL-TIME MONITORING
//
// Production agent-ը ՊԵՏՔ Է ունենա.
// • Success rate tracking
// • Tool performance metrics
// • Failure pattern detection
// • Alert thresholds
// ═══════════════════════════════════════════════════

export class AgentMonitor {
  private metrics: AgentMetrics = {
    totalRuns: 0,
    successfulRuns: 0,
    failedRuns: 0,
    hallucinationsCaught: 0,
    avgIterationsPerRun: 0,
    avgDurationMs: 0,
    toolCallCounts: {},
    failureReasons: {},
  };

  private durations: number[] = [];
  private iterationCounts: number[] = [];

  // Alert thresholds
  private readonly ALERT_FAILURE_RATE = 0.3; // 30%+ failures → alert
  private readonly ALERT_AVG_DURATION = 15000; // 15s+ avg → alert
  private readonly ALERT_HALLUCINATION_RATE = 0.1; // 10%+ hallucinations → alert

  recordRun(run: AgentRun): void {
    this.metrics.totalRuns++;

    const durationMs = run.endTime
      ? run.endTime.getTime() - run.startTime.getTime()
      : 0;

    this.durations.push(durationMs);
    this.metrics.avgDurationMs =
      this.durations.reduce((a, b) => a + b, 0) / this.durations.length;

    if (run.status === "completed") {
      this.metrics.successfulRuns++;
    } else {
      this.metrics.failedRuns++;
      if (run.failureReason) {
        this.metrics.failureReasons[run.failureReason] =
          (this.metrics.failureReasons[run.failureReason] || 0) + 1;
      }
    }

    if (run.status === "hallucination_detected") {
      this.metrics.hallucinationsCaught++;
    }

    // Tool call counts
    run.steps
      .filter((s) => s.type === "tool_call" && s.toolName)
      .forEach((s) => {
        this.metrics.toolCallCounts[s.toolName!] =
          (this.metrics.toolCallCounts[s.toolName!] || 0) + 1;
      });

    // Iteration count
    const iterations = run.steps.filter((s) => s.type === "thought").length;
    this.iterationCounts.push(iterations);
    this.metrics.avgIterationsPerRun =
      this.iterationCounts.reduce((a, b) => a + b, 0) /
      this.iterationCounts.length;

    this.checkAlerts();
  }

  displayDashboard(): void {
    const failureRate =
      this.metrics.totalRuns > 0
        ? this.metrics.failedRuns / this.metrics.totalRuns
        : 0;

    const successRate = 1 - failureRate;

    console.log(
      "\n" + chalk.bgMagenta.white.bold(" 📊 AGENT MONITORING DASHBOARD "),
    );
    console.log(chalk.magenta("═".repeat(60)));

    // Health indicator
    const health =
      successRate >= 0.9
        ? "🟢 HEALTHY"
        : successRate >= 0.7
          ? "🟡 DEGRADED"
          : "🔴 CRITICAL";
    console.log(chalk.white.bold(`System Health: ${health}`));
    console.log();

    // Core metrics
    console.log(chalk.white.bold("📈 Core Metrics"));
    console.log(`  Total Runs:          ${chalk.cyan(this.metrics.totalRuns)}`);
    console.log(`  Success Rate:        ${this.colorPercent(successRate)}`);
    console.log(
      `  Avg Duration:        ${chalk.cyan(Math.round(this.metrics.avgDurationMs))}ms`,
    );
    console.log(
      `  Avg Iterations:      ${chalk.cyan(this.metrics.avgIterationsPerRun.toFixed(1))}`,
    );
    console.log(
      `  Hallucinations:      ${chalk.yellow(this.metrics.hallucinationsCaught)} caught`,
    );
    console.log();

    // Tool usage
    if (Object.keys(this.metrics.toolCallCounts).length > 0) {
      console.log(chalk.white.bold("🔧 Tool Usage"));
      const sorted = Object.entries(this.metrics.toolCallCounts).sort(
        ([, a], [, b]) => b - a,
      );
      for (const [tool, count] of sorted) {
        const bar = "█".repeat(Math.min(count * 2, 20));
        console.log(`  ${tool.padEnd(25)} ${chalk.cyan(bar)} ${count}`);
      }
      console.log();
    }

    // Failure analysis
    if (Object.keys(this.metrics.failureReasons).length > 0) {
      console.log(chalk.white.bold("❌ Failure Analysis"));
      for (const [reason, count] of Object.entries(
        this.metrics.failureReasons,
      )) {
        console.log(`  ${chalk.red("•")} ${reason}: ${chalk.red(count)}x`);
      }
    }

    console.log(chalk.magenta("═".repeat(60)));
  }

  private checkAlerts(): void {
    const failureRate =
      this.metrics.totalRuns > 0
        ? this.metrics.failedRuns / this.metrics.totalRuns
        : 0;

    if (failureRate > this.ALERT_FAILURE_RATE && this.metrics.totalRuns >= 5) {
      console.log(
        chalk.bgRed.white(
          `\n🚨 ALERT: High failure rate ${(failureRate * 100).toFixed(0)}% (threshold: ${this.ALERT_FAILURE_RATE * 100}%)`,
        ),
      );
    }

    if (this.metrics.avgDurationMs > this.ALERT_AVG_DURATION) {
      console.log(
        chalk.bgYellow.black(
          `\n⚠️  SLOW: Avg duration ${Math.round(this.metrics.avgDurationMs)}ms exceeds ${this.ALERT_AVG_DURATION}ms`,
        ),
      );
    }
  }

  private colorPercent(rate: number): string {
    const pct = (rate * 100).toFixed(1) + "%";
    if (rate >= 0.9) return chalk.green(pct);
    if (rate >= 0.7) return chalk.yellow(pct);
    return chalk.red(pct);
  }

  getMetrics(): AgentMetrics {
    return { ...this.metrics };
  }
}
