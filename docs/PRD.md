# Product Requirements Document (PRD): Personal AI Agent Framework

## 1. Purpose & Vision
Build a lightweight, modular AI agent framework in plain JavaScript and Node.js. The framework enables a single developer to run autonomous, tool-using AI agents and multi-agent workflows locally using external LLM APIs, JSON file persistence, and a clean web interface—without Docker, TypeScript, MongoDB, local LLMs, or heavyweight agent frameworks.

## 2. Constraints & Non-Goals
- **Runtime**: Plain JavaScript (ES Modules) on Node.js (v20+/v24+).
- **No TypeScript**, **No Docker**, **No MongoDB**, **No local LLMs**, **No heavyweight frameworks** (e.g., LangChain, LlamaIndex).
- **Minimal dependencies**: Zero external runtime dependencies (uses Node.js built-ins: `http`, `fs/promises`, `path`, `crypto`, `fetch`, `node:test`).
- **Security**: API keys stored strictly in environment variables (`.env`), never exposed to frontend code.

## 3. Core Capabilities
### 3.1 Single-Agent Execution
- Accept user instructions via API or programmatic `Agent.run(input)`.
- Plan and reason using an API-accessible LLM.
- Select and invoke registered tools via structured function calling.
- Observe tool results and iterate in an execution loop until complete or `maxSteps` is reached.
- Return a structured response: `{ status, answer, steps, toolCalls, usage, conversationId }`.

### 3.2 Initial Toolset
1. **Calculator**: Safe mathematical expression evaluator (no `eval()`).
2. **Local File Reader**: Reads files strictly within the project root directory (prevents path traversal and symlink escape).
3. **Web Search**: Queries an external search API (e.g., Tavily or Brave/Serper-compatible endpoint via `SEARCH_API_KEY` / `SEARCH_API_URL`) with clear error handling when unconfigured.
4. **JSON Memory Reader & Writer**: Reads, writes, lists, and deletes persistent key-value memory entries stored as JSON files. Destructive actions (overwriting existing keys or deleting keys) require explicit user approval.

### 3.3 Multi-Agent Orchestration
- A **Manager** agent receives complex tasks, decomposes them, and delegates subtasks to specialist agents:
  - **Researcher**: Gathers information using web search and local file reading.
  - **Analyst**: Performs calculations, data synthesis, and structured analysis.
  - **Writer**: Drafts clear, structured final outputs from research and analysis.
- Manager synthesizes specialist outputs into a cohesive final response.

### 3.4 Safety & Governance
- **No Frontend Secrets**: Backend proxies all LLM and Search API calls; `.env` is gitignored.
- **Approval Gate**: Destructive tool actions pause execution and return `status: "approval_required"` with a pending action ID, resuming only after explicit approval (or rejecting cleanly on denial).
- **Directory Sandboxing**: File reader resolves real paths and enforces containment within `PROJECT_ROOT`.
- **Loop Protection**: `maxSteps` (default `10`) prevents infinite tool-calling loops.
- **Audit Logging**: Every tool call, arguments, approval status, and result are logged to `data/logs/` as JSONL.

### 3.5 Web Interface
- Lightweight HTML/CSS/JS UI served by Node's `http` server.
- Supports Single-Agent and Multi-Agent modes.
- Displays conversation history, step-by-step tool call traces, pending approval prompts (Approve / Reject), and JSON memory inspection.

## 4. Development Phases
1. **Phase 1 — PRD & Architecture**: Define requirements, module boundaries, data schemas, and safety model.
2. **Phase 2 — Single-Agent Prototype**: Implement config, LLM provider abstraction, tool registry, 4 initial tools, JSON memory, and `Agent` loop. Verify with unit and integration tests.
3. **Phase 3 — Multi-Agent System**: Implement Manager + Researcher/Analyst/Writer specialists and delegation tests.
4. **Phase 4 — Web Interface**: Implement HTTP server, REST endpoints, and browser UI. Verify end-to-end.
