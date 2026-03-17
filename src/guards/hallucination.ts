// ═══════════════════════════════════════════════════
// ԻՆՉՈՒ Է LLM-Ն ՀԱԼԼՈՒՑԻՆԱՑԻԱ ԱՆՈՒՄ — Խոր բացատրություն
//
// LLM-ը probabilistic text generator է։
// Նա "գիտի" ոչ թե ճշմարտությունը, այլ ամենահավանական
// հաջորդ token-ը։ Երբ context-ը բավական չէ —
// նա "հորինում" է հավանական բայց սխալ պատասխան։
//
// HALLUCINATION TYPES:
//
// 1. Factual Hallucination
//    LLM: "Aram Vardanyan-ն աշխատում է Google-ում"
//    Reality: Սա հորինված fact է
//
// 2. Tool Argument Hallucination
//    LLM calls: search_candidates({location: "Mars"})
//    Reality: LLM-ն location-ը հորինեց context-ից
//
// 3. Confident Wrong Answer
//    LLM: "Անպայման 3 candidates կան" (առանց search-ի)
//    Reality: LLM-ն search-ն անգամ չկանչեց
//
// 4. Tool Loop Hallucination
//    LLM calls same tool 5 times with same args
//    Reality: LLM-ն "կախվել" է loop-ի մեջ
//
// DETECTION STRATEGIES (սա կիրառում ենք):
// ✓ Grounding check — facts կա՞ն context-ում
// ✓ Consistency check — tool args հայտնի են?
// ✓ Repetition detection — loop detection
// ✓ Confidence scoring — uncertainty markers
// ═══════════════════════════════════════════════════

export interface HallucinationCheckResult {
  risk: "low" | "medium" | "high";
  score: number;           // 0.0 - 1.0 (1.0 = definite hallucination)
  reasons: string[];
  shouldBlock: boolean;
}

export class HallucinationGuard {
  private recentToolCalls: Array<{ name: string; argsHash: string }> = [];
  private readonly maxRepetitions = 3;

  // ─── Main check ─────────────────────────────────
  check(params: {
    toolName: string;
    toolArgs: Record<string, unknown>;
    conversationContext: string;
    allowedValues?: Record<string, string[]>; // known valid values
  }): HallucinationCheckResult {
    const reasons: string[] = [];
    let score = 0;

    // ── Check 1: Tool loop detection ──────────────
    const argsHash = JSON.stringify(params.toolArgs);
    const repetitions = this.recentToolCalls.filter(
      (c) => c.name === params.toolName && c.argsHash === argsHash
    ).length;

    if (repetitions >= this.maxRepetitions) {
      score += 0.8;
      reasons.push(
        `Tool "${params.toolName}" called ${repetitions} times with identical arguments — likely stuck in loop`
      );
    }

    // ── Check 2: Argument grounding ───────────────
    // Ստուգում ենք — tool-ի arguments-ները context-ից են?
    for (const [key, value] of Object.entries(params.toolArgs)) {
      if (typeof value === "string" && value.length > 3) {
        const isGrounded = params.conversationContext
          .toLowerCase()
          .includes(value.toLowerCase());

        if (!isGrounded) {
          score += 0.2;
          reasons.push(
            `Argument "${key}=${value}" not found in conversation context — may be hallucinated`
          );
        }
      }
    }

    // ── Check 3: Known valid values ───────────────
    if (params.allowedValues) {
      for (const [field, allowed] of Object.entries(params.allowedValues)) {
        const value = params.toolArgs[field] as string;
        if (value && !allowed.includes(value)) {
          score += 0.4;
          reasons.push(
            `Field "${field}" has value "${value}" which is not in allowed list: ${allowed.join(", ")}`
          );
        }
      }
    }

    // ── Check 4: Suspicious patterns ──────────────
    const argsStr = JSON.stringify(params.toolArgs).toLowerCase();
    const suspiciousPatterns = [
      { pattern: "example.com", reason: "Contains example domain" },
      { pattern: "test@", reason: "Contains test email" },
      { pattern: "lorem ipsum", reason: "Contains placeholder text" },
      { pattern: "john doe", reason: "Contains placeholder name" },
    ];

    for (const { pattern, reason } of suspiciousPatterns) {
      if (argsStr.includes(pattern)) {
        score += 0.5;
        reasons.push(`Suspicious pattern detected: ${reason}`);
      }
    }

    // Track this call
    this.recentToolCalls.push({ name: params.toolName, argsHash });
    if (this.recentToolCalls.length > 20) {
      this.recentToolCalls.shift();
    }

    const clampedScore = Math.min(score, 1.0);
    const risk =
      clampedScore >= 0.7 ? "high" : clampedScore >= 0.4 ? "medium" : "low";

    return {
      risk,
      score: clampedScore,
      reasons,
      shouldBlock: clampedScore >= 0.7,
    };
  }

  reset(): void {
    this.recentToolCalls = [];
  }
}