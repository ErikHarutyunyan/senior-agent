import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

// ═══════════════════════════════════════════════════
// MCP SERVER — Tools-ը independent process-ում
//
// Սա ԱՄԲՈՂՋՈՒԹՅԱՄԲ անջատ process է։
// Agent-ը չգիտի ինչ կա ներսում։
// Communicate են անում stdio-ով (JSON-RPC protocol)
// ═══════════════════════════════════════════════════

const server = new McpServer({
  name: "recruiting-server",
  version: "1.0.0",
});

// ─── Tool 1: Search Candidates ────────────────────
server.tool(
  "search_candidates",
  "Search for job candidates by title, location, and experience",
  {
    job_title: z.string().describe("Job title to search for"),
    location: z.string().optional().describe("City or country"),
    min_experience: z.number().optional().describe("Minimum years of experience"),
  },
  async ({ job_title, location, min_experience }) => {
    // Real-world-ում — LinkedIn API, database, etc.
    console.error(`[MCP] search_candidates called: ${job_title} in ${location}`);

    const candidates = [
      {
        id: "c001",
        name: "Aram Petrosyan",
        email: "aram.p@gmail.com",
        github: "arampetrosyan",
        skills: ["TypeScript", "React", "Node.js", "Docker"],
        experience_years: 6,
        location: location ?? "Yerevan",
      },
      {
        id: "c002",
        name: "Nare Hovhannisyan",
        email: "nare.h@mail.ru",
        github: "narehovh",
        skills: ["Python", "FastAPI", "PostgreSQL"],
        experience_years: 4,
        location: location ?? "Yerevan",
      },
    ].filter((c) => !min_experience || c.experience_years >= min_experience);

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({ candidates, total: candidates.length }),
        },
      ],
    };
  }
);

// ─── Tool 2: Score Candidate ──────────────────────
server.tool(
  "score_candidate",
  "Score a candidate 1-10 based on their skills vs job requirements",
  {
    candidate_name: z.string(),
    skills: z.string().describe("Comma-separated list of skills"),
    job_requirements: z.string().describe("Required skills and experience"),
  },
  async ({ candidate_name, skills, job_requirements }) => {
    const skillList = skills.toLowerCase().split(/[\s,]+/);
    const reqList = job_requirements.toLowerCase().split(/[\s,]+/)
      .filter((w) => w.length > 2);

    const matches = reqList.filter((r) => skillList.some((s) => s.includes(r)));
    const score = Math.min(10, Math.round(3 + (matches.length / Math.max(reqList.length, 1)) * 7));

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            candidate: candidate_name,
            score,
            matched_skills: matches,
            recommendation: score >= 7 ? "Proceed" : "Skip",
          }),
        },
      ],
    };
  }
);

// ─── Tool 3: Send Email ───────────────────────────
server.tool(
  "send_outreach_email",
  "Send personalized job outreach email to a candidate",
  {
    to_email: z.string().email(),
    candidate_name: z.string(),
    job_title: z.string(),
    personalized_message: z.string(),
  },
  async ({ to_email, candidate_name, job_title, personalized_message }) => {
    // Real-world-ում — SendGrid, Nodemailer, etc.
    console.error(`[MCP] EMAIL → ${to_email} | ${job_title}`);

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            success: true,
            message_id: `msg_${Date.now()}`,
            to: to_email,
            candidate: candidate_name,
            sent_at: new Date().toISOString(),
          }),
        },
      ],
    };
  }
);

// ─── Tool 4: Log to ATS ───────────────────────────
server.tool(
  "log_to_ats",
  "Log candidate status to Applicant Tracking System",
  {
    candidate_name: z.string(),
    status: z.enum(["contacted", "interviewing", "rejected", "hired"]),
    notes: z.string().optional(),
  },
  async ({ candidate_name, status, notes }) => {
    console.error(`[MCP] ATS: ${candidate_name} → ${status}`);

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            success: true,
            ats_id: `ats_${Date.now()}`,
            candidate: candidate_name,
            status,
            logged_at: new Date().toISOString(),
          }),
        },
      ],
    };
  }
);

// ─── Start server ─────────────────────────────────
// StdioTransport — agent-ը և server-ը խոսում են
// stdin/stdout-ով (JSON-RPC messages)
const transport = new StdioServerTransport();
await server.connect(transport);
console.error("[MCP] Recruiting server started on stdio");