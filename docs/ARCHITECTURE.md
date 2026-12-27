# Architecture Document: Personal AI Agent Framework

## 1. System Overview

The framework is organized into six cohesive, dependency-free Node.js (ESM) modules:

```
public/                  # Vanilla HTML/CSS/JS web interface
src/
  config.js              # Environment variable loading & runtime defaults
  llm/
    provider.js          # BaseLLMProvider, OpenAICompatibleProvider, GeminiProvider, MockProvider
  memory/
    jsonMemory.js        # Conversation history & persistent KV memory in JSON files
  tools/
    registry.js          # Tool registration, schema validation, approval gate, logging
    calculator.js        # Safe recursive-descent math parser
    fileReader.js        # Sandboxed project file reader
    webSearch.js         # External search API client
    memoryTools.js       # Memory read/write/list/delete tools
  agent/
    agent.js             # Reusable Agent class & bounded execution loop
  multiagent/
    manager.js           # Manager + Researcher, Analyst, Writer specialist orchestration
  server.js              # Lightweight Node HTTP server & REST API
data/                    # Runtime JSON storage (conversations, memory, logs)
tests/                   # Unit & integration tests using node:test
```

## 2. Core Abstractions

### 2.1 LLM Provider Abstraction (`src/llm/provider.js`)

All providers implement:

```js
async complete({ messages, tools, temperature, maxTokens })
// Returns: { content: string | null, toolCalls: Array<{ id, name, arguments }>, usage: object }
```

- **OpenAICompatibleProvider**: Calls `POST {LLM_BASE_URL}/chat/completions` using `LLM_API_KEY` and `LLM_MODEL`. Works with OpenAI, Groq, OpenRouter, Together, etc.
- **GeminiProvider**: Calls Google Generative Language `generateContent` endpoint using `GEMINI_API_KEY` and `LLM_MODEL` (maps normalized messages and tool schemas).
- **MockProvider**: Deterministic scripted responses for offline unit & integration testing.

### 2.2 Tool Registry (`src/tools/registry.js`)

Each tool is registered with:

- `name`: Unique identifier
- `description`: Description exposed to the LLM
- `parameters`: JSON Schema object
- `destructive`: Boolean or predicate `(args, context) => boolean`
- `execute(args, context)`: Async handler returning structured JSON-serializable result

When `destructive` evaluates to `true` and no prior approval exists for that action, the registry returns an approval-required signal instead of executing.

### 2.3 Agent Execution Loop (`src/agent/agent.js`)

```
User Input
  │
  ▼
Load Conversation Memory ──► Build System + History Messages
  │
  ▼
Loop (step = 1 .. maxSteps):
  ├─ Call LLMProvider.complete({ messages, tools })
  ├─ If toolCalls.length === 0:
  │     Save assistant response to memory
  │     Return { status: "completed", answer, steps, toolCalls, usage, conversationId }
  └─ For each toolCall:
        ├─ Check approval gate (if destructive & unapproved):
        │     Persist pending state & return { status: "approval_required", pendingApproval, ... }
        ├─ Execute tool via ToolRegistry
        ├─ Log tool call + result to JSONL logger
        └─ Append tool result message & continue loop
  │
  ▼
If step > maxSteps:
  Return { status: "max_steps_reached", answer, steps, toolCalls, usage, conversationId }
```

### 2.4 JSON Memory (`src/memory/jsonMemory.js`)

- **Conversation Store** (`data/conversations/<id>.json`): Stores `{ id, createdAt, updatedAt, messages, pendingState }`.
- **Knowledge/KV Store** (`data/memory/store.json`): Stores `{ [key]: { value, updatedAt } }`.
- **Audit Log** (`data/logs/tool-calls.jsonl`): Append-only JSON Lines recording timestamp, agentName, conversationId, toolName, args, status, and result/error.

### 2.5 Multi-Agent Delegation (`src/multiagent/manager.js`)

- **Manager** is an `Agent` equipped with a `delegate_task` tool (`{ specialist, task, context }`).
- Specialist agents (`researcher`, `analyst`, `writer`) are distinct `Agent` instances with scoped system prompts and tool subsets:
  - `researcher`: `web_search`, `read_file`, `memory_read`
  - `analyst`: `calculator`, `read_file`, `memory_read`
  - `writer`: `memory_read`, `memory_write`
- Delegation traces are aggregated and returned in the Manager's structured response.

### 2.6 Security Boundaries

1. **Path Sandboxing**: `fileReader` resolves `path.resolve(projectRoot, targetPath)` and `fs.realpath()` to verify the target stays inside `projectRoot` and blocks `.env` / secret files.
2. **Secret Isolation**: API keys are read only in `src/config.js` on the server. Frontend communicates solely with `/api/*` endpoints.
3. **Approval Gate**: Destructive memory writes/deletes pause execution until explicitly approved via `POST /api/approvals/:id`.
4. **No `eval`**: Calculator uses a custom recursive-descent parser.
