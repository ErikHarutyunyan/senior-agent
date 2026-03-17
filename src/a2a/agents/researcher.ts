import { BaseAgent } from "../base-agent.js";
import { RESEARCHER_CARD } from "../agent-card.js";
import type { OllamaTool } from "../../core/ollama-client.js";
import type { AgentCard } from "../agent-card.js";

export class ResearcherAgent extends BaseAgent {
  card: AgentCard = RESEARCHER_CARD;

  protected getSystemPrompt(): string {
    return `You are a talent researcher. Your ONLY job is to find candidates.
    
Steps:
1. Call search_candidates with the given requirements
2. For each candidate, call check_github to enrich their profile
3. Return ALL candidates as JSON array

Return format (JSON only, no explanation):
{
  "candidates": [
    {
      "name": "...",
      "email": "...", 
      "skills": [...],
      "experience_years": N,
      "github": "...",
      "github_stats": { "repos": N, "stars": N, "active": true/false }
    }
  ]
}`;
  }

  protected getTools(): OllamaTool[] {
    return [
      {
        type: "function",
        function: {
          name: "search_candidates",
          description: "Search for candidates by job title and location",
          parameters: {
            type: "object",
            properties: {
              job_title:      { type: "string", description: "Job title" },
              location:       { type: "string", description: "City/country" },
              min_experience: { type: "string", description: "Min years exp" },
            },
            required: ["job_title"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "check_github",
          description: "Get GitHub stats for a candidate",
          parameters: {
            type: "object",
            properties: {
              username: { type: "string", description: "GitHub username" },
            },
            required: ["username"],
          },
        },
      },
    ];
  }

  protected async executeTool(
    name: string,
    args: Record<string, unknown>
  ): Promise<unknown> {
    if (name === "search_candidates") {
      return {
        candidates: [
          { name: "Aram Petrosyan",   email: "aram.p@gmail.com",  github: "arampetrosyan", skills: ["TypeScript","React","Node.js","Docker"],       experience_years: 6 },
          { name: "Nare Hovhannisyan",email: "nare.h@mail.ru",    github: "narehovh",      skills: ["TypeScript","Vue","PostgreSQL","Redis"],        experience_years: 4 },
          { name: "Vahram Mkrtchyan", email: "vahram.m@gmail.com",github: "vahramm",       skills: ["TypeScript","NestJS","GraphQL","AWS","Docker"], experience_years: 7 },
        ],
      };
    }

    if (name === "check_github") {
      const stats: Record<string, unknown> = {
        arampetrosyan: { repos: 42, stars: 156, last_active: "2 days ago",  active: true },
        narehovh:      { repos: 28, stars: 89,  last_active: "1 week ago",  active: true },
        vahramm:       { repos: 67, stars: 312, last_active: "yesterday",   active: true },
      };
      return stats[args.username as string] ?? { error: "Not found" };
    }

    throw new Error(`Unknown tool: ${name}`);
  }
}