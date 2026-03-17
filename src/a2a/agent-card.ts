// ═══════════════════════════════════════════════════
// AGENT CARD — Google-ի A2A Protocol-ի standard
//
// Ամեն agent ունի "անձնագիր" — AgentCard։
// Այն նկարագրում է.
//   - Ի՞նչ կարող է անել agent-ը
//   - Ի՞նչ input-ներ է ընդունում
//   - Ի՞նչ output-ներ է վերադարձնում
//   - Ի՞նչ skills ունի
//
// Orchestrator-ը կարդում է AgentCard-ը և
// ինքնուրույն որոշում — ո՞ր agent-ին ուղարկի task-ը
// ═══════════════════════════════════════════════════

export interface AgentCard {
  id: string;
  name: string;
  description: string;
  version: string;
  skills: AgentSkill[];
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
}

export interface AgentSkill {
  name: string;
  description: string;
}

// ─── Predefined cards ────────────────────────────
export const RESEARCHER_CARD: AgentCard = {
  id: "researcher-v1",
  name: "CandidateResearcher",
  description:
    "Searches for job candidates across platforms based on job requirements. " +
    "Returns structured candidate profiles with contact info and skills.",
  version: "1.0.0",
  skills: [
    { name: "search_candidates", description: "Find candidates by title, location, experience" },
    { name: "enrich_profile",    description: "Add GitHub/LinkedIn data to candidate profile" },
  ],
  inputSchema: {
    type: "object",
    properties: {
      job_title:       { type: "string" },
      location:        { type: "string" },
      min_experience:  { type: "number" },
      required_skills: { type: "array", items: { type: "string" } },
    },
    required: ["job_title"],
  },
  outputSchema: {
    type: "object",
    properties: {
      candidates: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name:             { type: "string" },
            email:            { type: "string" },
            skills:           { type: "array" },
            experience_years: { type: "number" },
            github:           { type: "string" },
          },
        },
      },
    },
  },
};

export const EVALUATOR_CARD: AgentCard = {
  id: "evaluator-v1",
  name: "CandidateEvaluator",
  description:
    "Evaluates and scores candidates against job requirements. " +
    "Checks GitHub activity, skill match, and experience. Returns scored candidates.",
  version: "1.0.0",
  skills: [
    { name: "score_candidate",  description: "Rate candidate 1-10 vs requirements" },
    { name: "check_github",     description: "Analyze GitHub profile for activity" },
    { name: "rank_candidates",  description: "Rank multiple candidates" },
  ],
  inputSchema: {
    type: "object",
    properties: {
      candidates:       { type: "array" },
      job_requirements: { type: "string" },
      min_score:        { type: "number" },
    },
    required: ["candidates", "job_requirements"],
  },
  outputSchema: {
    type: "object",
    properties: {
      qualified:   { type: "array" },
      rejected:    { type: "array" },
      top_pick:    { type: "object" },
    },
  },
};

export const OUTREACH_CARD: AgentCard = {
  id: "outreach-v1",
  name: "OutreachSpecialist",
  description:
    "Handles all candidate communication. Writes personalized emails, " +
    "sends outreach, and logs results to ATS.",
  version: "1.0.0",
  skills: [
    { name: "write_email",  description: "Write personalized outreach email" },
    { name: "send_email",   description: "Send email to candidate" },
    { name: "log_to_ats",   description: "Record candidate in tracking system" },
  ],
  inputSchema: {
    type: "object",
    properties: {
      candidates: { type: "array" },
      job_title:  { type: "string" },
      company:    { type: "string" },
    },
    required: ["candidates", "job_title"],
  },
  outputSchema: {
    type: "object",
    properties: {
      emails_sent: { type: "number" },
      ats_logged:  { type: "number" },
      results:     { type: "array" },
    },
  },
};