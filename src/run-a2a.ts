import { RecruitingOrchestrator } from "./a2a/orchestrator.js";

const orchestrator = new RecruitingOrchestrator();

await orchestrator.execute({
  job_title:       "Senior TypeScript Developer",
  location:        "Yerevan",
  min_experience:  5,
  required_skills: ["TypeScript", "Node.js", "Docker"],
  company:         "TechCorp Armenia",
});