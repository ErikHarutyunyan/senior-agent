import { BaseAgent } from "../base-agent.js";
import { OUTREACH_CARD } from "../agent-card.js";
import type { OllamaTool } from "../../core/ollama-client.js";
import type { AgentCard } from "../agent-card.js";

export class OutreachAgent extends BaseAgent {
  card: AgentCard = OUTREACH_CARD;

  protected getSystemPrompt(): string {
    return `You are an outreach specialist. Contact qualified candidates professionally.

Steps:
1. For each candidate, call send_outreach_email with a personalized message
2. After emailing, call log_to_ats with status "contacted"
3. Count totals

Return format (JSON only):
{
  "emails_sent": N,
  "ats_logged": N,
  "results": [ { "name": "...", "email": "...", "status": "sent" } ]
}`;
  }

  protected getTools(): OllamaTool[] {
    return [
      {
        type: "function",
        function: {
          name: "send_outreach_email",
          description: "Send personalized job offer email",
          parameters: {
            type: "object",
            properties: {
              to_email:             { type: "string", description: "Recipient email" },
              candidate_name:       { type: "string", description: "Candidate name" },
              job_title:            { type: "string", description: "Role we're offering" },
              personalized_message: { type: "string", description: "Custom message" },
            },
            required: ["to_email", "candidate_name", "job_title", "personalized_message"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "log_to_ats",
          description: "Log candidate to ATS system",
          parameters: {
            type: "object",
            properties: {
              candidate_name: { type: "string", description: "Candidate name" },
              status:         { type: "string", description: "contacted / rejected / interviewing" },
              notes:          { type: "string", description: "Notes" },
            },
            required: ["candidate_name", "status"],
          },
        },
      },
    ];
  }

  protected async executeTool(
    name: string,
    args: Record<string, unknown>
  ): Promise<unknown> {
    if (name === "send_outreach_email") {
      console.log(`\n  📧 EMAIL → ${args.to_email} | ${args.job_title}`);
      return { success: true, message_id: `msg_${Date.now()}` };
    }

    if (name === "log_to_ats") {
      console.log(`  📋 ATS: ${args.candidate_name} → ${args.status}`);
      return { success: true, ats_id: `ats_${Date.now()}` };
    }

    throw new Error(`Unknown tool: ${name}`);
  }
}