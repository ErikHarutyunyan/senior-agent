import { BrowserAgent } from "./browser/browser-agent.js";
import { resolve } from "path";

const agent = new BrowserAgent();

await agent.applyToJob({
  jobUrl: `file:///${resolve("test-form.html").replace(/\\/g, "/")}`,
  jobTitle: "Senior TypeScript Developer",
  applicant: {
    full_name: "Aram Petrosyan",
    email: "aram.p@gmail.com",
    phone: "+374 91 123456",
    years_experience: 6,
    cover_letter:
      "I am excited to apply for the Senior TypeScript Developer position.",
    linkedin_url: "https://linkedin.com/in/arampetrosyan",
  },
});
