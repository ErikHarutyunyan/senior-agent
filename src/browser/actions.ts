// ═══════════════════════════════════════════════════
// TYPED ACTIONS — LLM-ը սրանք կանչում է
// ═══════════════════════════════════════════════════

export type BrowserAction =
  | { type: "navigate";     url: string }
  | { type: "fill";         selector: string; value: string; field: string }
  | { type: "click";        selector: string; description: string }
  | { type: "wait";         ms: number }
  | { type: "screenshot";   label: string }
  | { type: "check_page";   reason: string }
  | { type: "done";         summary: string; success: boolean };

export interface BrowserPlan {
  goal: string;
  actions: BrowserAction[];
  current_step: number;
  completed: boolean;
  notes: string;
}