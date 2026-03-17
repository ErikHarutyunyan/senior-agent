# Senior AI Engineer Project — Full Documentation

## Ծրագրի Նպատակը

Ամբողջական Autonomous Recruiting Agent համակարգ, որը կառուցված է Ollama (local, անվճար) մոդելի վրա։ Համակարգը ցույց է տալիս թե ինչպես LLM-ները վերածվում են autonomous agents-ների, ինչպես agents-ը համագործակցում են (A2A), և ինչպես browser-ը ավտոմատ կառավարվում է։

---

## Օգտագործված Տեխնոլոգիաներ

- **Runtime:** Node.js 22 + TypeScript
- **LLM:** Ollama (qwen3-coder:30b) — local, անվճար
- **MCP:** @modelcontextprotocol/sdk
- **Browser:** Playwright + Chromium
- **Logging:** Chalk (colored terminal output)
- **Validation:** Zod

---

## Project Structure

```
senior-agent/
  src/
    core/
      types.ts
      ollama-client.ts
      agent-loop.ts
    guards/
      hallucination.ts
      schema-guard.ts
    observability/
      reasoning-log.ts
      monitor.ts
    tools/
      candidate-tools.ts
    mcp/
      server/
        recruiting-server.ts
      client/
        mcp-client.ts
    a2a/
      agent-card.ts
      base-agent.ts
      agents/
        researcher.ts
        evaluator.ts
        outreach.ts
      orchestrator.ts
    browser/
      browser-manager.ts
      browser-agent.ts
      actions.ts
    agent.ts
    agent-mcp.ts
    run-a2a.ts
    run-browser.ts
    run-full-system.ts
  test-form.html
  screenshots/
```

---

## Ֆայլերի Բացատրություն

### CORE — Հիմք

#### `src/core/types.ts`
Ամբողջ project-ի TypeScript type-երը։ Սահմանում է.
- `AgentConfig` — model, temperature, maxIterations, timeout
- `AgentStatus` — idle, thinking, tool_calling, failed, hallucination_detected
- `ReasoningStep` — ամեն LLM step-ի structure (thought, tool_call, tool_result)
- `AgentRun` — մեկ agent run-ի ամբողջ history
- `AgentMetrics` — monitoring-ի metrics

**Ինչու կարևոր է:** Strongly typed system → compile-time errors → production safety.

#### `src/core/ollama-client.ts`
Ollama API-ի wrapper։ Լուծում է 4 հիմնական agent failure-ները.

| Failure | Խնդիր | Fix |
|---------|--------|-----|
| Non-deterministic | temperature=1 → random behavior | temperature=0 |
| Timeout | LLM կախվում է | AbortController + 120s timeout |
| No retry | Network error → crash | Exponential backoff, 3 attempts |
| Unparseable output | JSON-ի փոխարեն text | Structured prompt + JSON cleanup |

Հիմնական methods.
- `chat()` — basic LLM call with timeout
- `chatStructured<T>()` — JSON output guaranteed
- `chatWithTools()` — tool calling (Ollama format)
- `stripThinking()` — qwen3 `<think>` tags-ը հեռացնում է

---

### GUARDS — Hallucination-ի Կանխարգելում

#### `src/guards/hallucination.ts`
LLM hallucination-ի detection և blocking։

**Ինչու է LLM-ն hallucinate անում:**
LLM-ը probabilistic text generator է, ոչ թե ճշմարտության աղբյուր։ Երբ context-ը բավական չէ, նա "հորինում" է հավանական բայց սխալ պատասխան։

**4 Hallucination Types.**

1. **Factual** — "Candidate-ը Google-ում է աշխատում" (հորինված fact)
2. **Tool Argument** — `search({location: "Mars"})` (context-ից չի գալիս)
3. **Confident Wrong** — ասում է "3 candidates կան" առանց search-ի
4. **Tool Loop** — same tool-ը 5 անգամ same args-ով

**Detection Strategies.**
- Grounding check — argument-ը conversation-ում կա՞
- Repetition detection — same tool + same args → loop
- Known values check — allowed values-ի list
- Suspicious patterns — "example.com", "john doe" և այլն

**Scoring:** 0.0–1.0, score >= 0.7 → block

---

### OBSERVABILITY — Monitoring

#### `src/observability/reasoning-log.ts`
LLM-ի "մտքերը" capture անող logger։

**Ի՞նչ է log-ում.**
- Ամեն tool call (անուն, input, output, timing)
- LLM-ի reasoning-ը
- Hallucination risk per step
- Run summary (duration, iterations, tool calls)

**Step Types:** thought, tool_call, tool_result, final_answer, error

#### `src/observability/monitor.ts`
Real-time agent monitoring dashboard։

**Ի՞նչ է track-ում.**
- Success/failure rate
- Average duration per run
- Tool usage frequency (bar chart)
- Failure pattern analysis

**Alert Thresholds.**
- Failure rate > 30% → 🔴 ALERT
- Avg duration > 15s → ⚠️ SLOW
- Hallucination rate > 10% → 🔴 ALERT

---

### MCP — Model Context Protocol

#### `src/mcp/server/recruiting-server.ts`
MCP Server — tools-ը separate service-ում։

**Ի՞նչ է MCP-ն:**
Model Context Protocol-ը (Anthropic-ի standard) թույլ է տալիս tools-ը separate processes-ում աշխատեն։ Agent-ը MCP-ի միջոցով կանչում է tools-ը։

**Exposed Tools.**
- `search_candidates` — candidates-ի որոնում
- `score_candidate` — candidate-ի գնահատում
- `send_outreach_email` — email ուղարկելու simulation
- `log_to_ats` — ATS (Applicant Tracking System) logging

**Transport:** stdio (standard input/output)

#### `src/mcp/client/mcp-client.ts`
MCP Client — agent-ի կողմից server-ի հետ խոսող մաս։

**Methods.**
- `connect(serverPath)` — server process-ը spawn անում է
- `listTools()` — server-ից tools-ի list ստանում
- `callTool(name, args)` — tool-ը կանչում

**Windows Fix:** `npx.cmd` (ոչ `npx`) Windows-ում spawn-ի համար

---

### A2A — Agent-to-Agent Collaboration

#### `src/a2a/agent-card.ts`
Google-ի A2A Protocol-ի standard — agent-ի "անձնագիր"։

**AgentCard-ը պարունակում է.**
- id, name, description, version
- skills (ի՞նչ կարող է անել)
- inputSchema (ի՞նչ ստանում)
- outputSchema (ի՞նչ վերադարձնում)

**Defined Cards.**
- `RESEARCHER_CARD` — candidate-ների հայտնաբերում
- `EVALUATOR_CARD` — scoring + GitHub check
- `OUTREACH_CARD` — email + ATS logging

#### `src/a2a/base-agent.ts`
Abstract base class բոլոր agents-ի համար (DRY principle)։

**Shared Logic (base-ում).**
- LLM call loop
- Tool execution
- Error handling
- Logging

**Subclass-ները override են անում.**
- `getTools()` — ի՞նչ tools ունի
- `executeTool()` — ինչպե՞ս execute անի
- `getSystemPrompt()` — ի՞նչ դեր ունի

#### `src/a2a/agents/researcher.ts`
CandidateResearcher Agent։

**Responsibility:** Candidates-ի հայտնաբերում և GitHub enrichment
**Tools:** search_candidates, check_github
**Output:** candidates array with GitHub stats

#### `src/a2a/agents/evaluator.ts`
CandidateEvaluator Agent։

**Responsibility:** Candidate-ների scoring-ը job requirements-ի դեմ

**Key Decision — Tool-less Evaluation:**
Evaluation-ը pure reasoning task է — LLM-ն data-ն արդեն ունի։
Tool calling-ը ONLY external actions-ի համար է։
Scoring-ը deterministic algorithm-ով (code, ոչ LLM loop)։

**Algorithm:**
- Skill match percentage × 8 = base score
- Experience >= 5 years → +2 bonus
- Experience >= 3 years → +1 bonus
- Score >= 7 → qualified

**Output:** qualified[], rejected[], top_pick

#### `src/a2a/agents/outreach.ts`
OutreachSpecialist Agent։

**Responsibility:** Qualified candidates-ին email ուղարկել + ATS-ում log անել
**Tools:** send_outreach_email, log_to_ats
**Output:** emails_sent count, ats_logged count

#### `src/a2a/orchestrator.ts`
Recruiting Pipeline-ի orchestrator։

**Orchestrator-ը ԻՆՔԸ agent չէ** — workflow engine է.

**Stages.**
1. Research → ResearcherAgent
2. Evaluation → EvaluatorAgent
3. Outreach → OutreachAgent

**Production Patterns.**
- Context passing — agent-ները data share են անում
- Graceful degradation — evaluation fail → proceed with all candidates
- Stage metrics — timing per agent
- Early stop — research fail → abort (logical)

---

### BROWSER — Browser Automation

#### `src/browser/browser-manager.ts`
Playwright wrapper — browser-ի կառավարում։

**Methods.**
- `launch(headless)` — Chromium-ը բացում (false = visible)
- `navigate(url)` — page-ը բացում
- `fillInput(selector, value)` — form field-ը լրացնում
- `clickElement(selector)` — button/link-ը click
- `getSnapshot()` — page-ի LLM-friendly snapshot

**getSnapshot() — Key Feature:**
LLM-ը browser-ը չի "տեսնում"։ Snapshot-ն return է անում.
- Page URL + title
- Visible text (3000 chars max)
- All input fields (label, name, id, css_selector)
- All buttons
- All links

**Selector Strategies (fallback chain).**
1. Direct CSS selector
2. Text-based
3. Placeholder text
4. ARIA role

**Production Features.**
- Human-like delays (100-800ms random)
- Custom User-Agent (anti-bot)
- Screenshot on every key action
- Console error logging

#### `src/browser/browser-agent.ts`
LLM-controlled browser agent։

**2-Phase Architecture (loop problem fix).**

Phase 1 — Planning (LLM, ONCE):
LLM-ը snapshot-ը տեսնում է մեկ անգամ և return է անում complete fill plan։

Phase 2 — Execution (Code, no LLM):
Code-ը execute է անում plan-ը deterministicly, submit-ը click անում, success-ը verify անում։

**Ինչու 2-phase:**
LLM loop-ի մեջ → filled fields-ը "forget" է անում → infinite repetition։
One-shot planning → loop impossible։

**Submit Strategies (fallback chain).**
1. `button[type='submit']`
2. `#submit-btn`
3. `button` (first)
4. `input[type='submit']`

#### `src/browser/actions.ts`
Typed browser actions-ի definitions.

`BrowserAction` union type.
- navigate, fill, click, wait, screenshot, check_page, done

---

### ENTRY POINTS

#### `src/agent.ts`
Single agent version (without MCP, without A2A)։
Full recruiting agent-ը հallucinaton guard-ով, logging-ով, monitoring-ով։
Testing-ի և baseline comparison-ի համար։

#### `src/agent-mcp.ts`
MCP-ի վրա աշխատող agent version։
Tools-ը MCP Server-ից ստանում — ոչ hardcoded։

#### `src/run-a2a.ts`
A2A pipeline entry point.
RecruitingOrchestrator-ը run անում — 3 agents, 3 stages։

#### `src/run-browser.ts`
Browser agent entry point (isolated)։
Testing-ի համար — only form filling demo։

#### `src/run-full-system.ts`
Full system entry point — ամեն ինչ միասին.
Phase 1: A2A Pipeline (Research + Evaluate + Outreach)
Phase 2: Browser Agent (Auto-apply)
Phase 3: Full system report

---

## Ինչ Սովորեցինք

### Agent Failures — Ինչու են Agents Fail Լինում

| Failure Type | Պատճառ | Fix |
|---|---|---|
| Infinite loop | LLM forgets history | MAX_ITERATIONS + MAX_TOOL_CALLS |
| Hallucination | Insufficient context | HallucinationGuard |
| Timeout | Model slow/stuck | AbortController |
| Parse error | LLM returns text not JSON | Structured prompts + retry |
| Non-deterministic | High temperature | temperature=0 |
| Tool loop | LLM repeats same call | Repetition detection |

### Hallucination — Խորը Հասկացողություն

LLM-ը probabilistic token predictor-ն է։ Նա "գիտի" ոչ թե ճշմարտությունը, այլ ամենահավանական հաջորդ token-ը։

**Detection Layers.**
1. Tool argument grounding — arguments context-ից են?
2. Loop detection — same tool + args N times?
3. Confidence scoring — 0.0 to 1.0
4. Hard blocking — score >= 0.7 → refuse execution

### Deterministic Control

```
temperature = 0    → same input = same output
top_p = 0.1       → even more focused
seed = 42         → reproducible (debug mode)
```

### MCP vs Direct Tool Calling

| Approach | Use Case |
|---|---|
| Direct Tool Calling | Simple, single agent |
| MCP | Multiple agents sharing tools, microservices |

### A2A vs Single Agent

| Approach | Pros | Cons |
|---|---|---|
| Single Agent | Simple | One failure = all fails |
| A2A Multi-Agent | Isolated failures, specialized | More complex |

---

## System Flow

```
User Request
     │
     ▼
RecruitingOrchestrator
     │
     ├─► ResearcherAgent
     │     ├─ search_candidates (MCP tool)
     │     └─ check_github (MCP tool)
     │           │
     │           ▼ candidates[]
     │
     ├─► EvaluatorAgent
     │     └─ deterministic scoring
     │           │
     │           ▼ qualified[]
     │
     ├─► OutreachAgent
     │     ├─ send_outreach_email (MCP tool)
     │     └─ log_to_ats (MCP tool)
     │
     └─► BrowserAgent
           ├─ navigate(job portal)
           ├─ LLM builds fill plan (ONCE)
           ├─ execute fill plan (deterministic)
           └─ submit + verify
```

---

## Commands

```bash
# Single agent (with MCP)
npx tsx src/agent-mcp.ts

# A2A pipeline only
npx tsx src/run-a2a.ts

# Browser agent only
npx tsx src/run-browser.ts

# Full system
npx tsx src/run-full-system.ts
```

---

## Performance Results

| Stage | Agent | Duration |
|---|---|---|
| Research | ResearcherAgent | ~45s |
| Evaluation | EvaluatorAgent | ~50ms |
| Outreach | OutreachAgent | ~55s |
| Browser | BrowserAgent | ~30s |
| **Total** | **Full System** | **~2.5 min** |

*Evaluation-ը 50ms-ն է որովհետև tool-less approach ենք ընտրել — pure code scoring.*

---

## Key Insights

1. **LLM-ը execution engine չէ** — LLM-ը DECIDE-ում է, code-ը EXECUTE-ում է
2. **Tool calling ≠ always right** — Simple computations → code, not LLM
3. **One-shot planning > iterative planning** — Fewer LLM calls = fewer failures
4. **temperature=0 production-ում** — Predictable behavior critical-ն է
5. **Hallucination inevitable** — Guard-ն ու detection-ն ավելի կարևոր են քան prevention
6. **Agent failure modes** — Timeout, loop, parse, hallucination — բոլորը handle արա

---

*Senior AI Engineer Project — Built with Ollama (local, free) | TypeScript | MCP | A2A | Playwright*
