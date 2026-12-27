# 🪐 Architecture Document: Personal AI Agent Framework

A zero-dependency, high-intelligence orchestrator designed to manage complex tasks through specialized agents, vast public toolsets, and delightful telemetry.

## 🏗️ 1. System Overview

The framework is organized into six cohesive, dependency-free Node.js (ESM) modules:

```text
public/                  # Vanilla HTML/CSS/JS web interface (Cozy UI/UX)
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
    manager.js           # Manager + Specialist orchestration (Researcher, Analyst, Writer)
  server.js              # Lightweight Node HTTP server & REST API
data/                    # Runtime JSON storage (conversations, memory, logs)
tests/                   # Unit & integration tests using node:test
```

## 🧠 2. Core Abstractions

### 2.1 LLM Provider Abstraction (`src/llm/provider.js`)

All providers implement a standardized interface for intelligent reasoning:

```js
async complete({ messages, tools, temperature, maxTokens })
// Returns: { content: string | null, toolCalls: Array<{ id, name, arguments }>, usage: object }
```

- **OpenAICompatibleProvider**: Connects to OpenAI, Groq, OpenRouter, Together, etc., via standard Chat Completions.
- **GeminiProvider**: Native integration with Google Generative Language API.
- **MockProvider**: Deterministic responses for rock-solid unit & integration testing.

### 2.2 Smart Tool Routing (`src/tools/smartRouter.js`)

To prevent "hallucinated" or unresponsive tool calls (like unauthenticated Google Sheets), the framework uses an **Intent-Aware Routing Engine**:

1.  **Smart Filtering**: Only tools that are actually *configured* (e.g., have valid API keys) are injected into the agent's context.
2.  **Domain Boosting**: The router analyzes user intent (e.g., "weather", "joke", "space") to prioritize highly relevant tools (e.g., `public_fun_spark`, `open_meteo_weather`) from the massive 1,500+ tool catalog.
3.  **Dynamic Injection**: Even if an agent has access to 100+ connectors, it only "sees" the ~8 most relevant ones for the current prompt, keeping the reasoning context clean and efficient.

### 2.3 The Agent Execution Loop (`src/agent/agent.js`)

The agent operates in a bounded, safe, and observable loop:

```text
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
        ├─ Execute tool via ToolRegistry (with strict timeout protection)
        ├─ Log tool call + result to JSONL logger
        └─ Append tool result message & continue loop
  │
  ▼
If step > maxSteps:
  Return { status: "max_steps_reached", answer, steps, toolCalls, usage, conversationId }
```

### 2.4 Data Persistence (`src/memory/jsonMemory.js`)

- **Conversation Store** (`data/conversations/<id>.json`): Persistent, structured chat history.
- **Knowledge/KV Store** (`data/memory/store.json`): A long-term, searchable memory for facts and context.
- **Audit Log** (`data/logs/tool-calls.jsonl`): Append-only JSON Lines recording every tool interaction for debugging and telemetry.

### 2.5 Multi-Agent Orchestration (`src/multiagent/manager.js`)

The **Manager Agent** acts as an orchestrator for a swarm of specialists:

- **Manager**: Equipped with `delegate_task` to assign work to sub-agents.
- **Specialists**: Distinct `Agent` instances with highly scoped roles:
  - `researcher`: `web_search`, `public_api_search`, `read_file`, `memory_read`.
  - `analyst`: `calculator`, `read_file`, `memory_read`.
  - `writer`: `memory_read`, `memory_write`.
- **Aggregation**: The Manager synthesizes all specialist outputs into a single, cohesive response.

### 2.6 Public API Hub (`src/connectors/publicApis.js`)

The framework includes a massive, zero-auth **Public API Directory**:
- **1,496+ No-Key APIs**: Instant access to data on weather, space, anime, finance, trivia, and more.
- **Direct Execution**: The `public_api_call` tool allows agents to query any REST/JSON endpoint instantly.
- **Live Presets**: Curated "sparks" for instant exploration without any setup.

## 🛡️ 3. Security & Reliability

1.  **Path Sandboxing**: `fileReader` uses `fs.realpath()` to prevent directory traversal attacks, ensuring access stays strictly within the project root.
2.  **Secret Isolation**: API keys are never exposed to the client. The frontend communicates only via `/api/*` endpoints.
3.  **Approval Gate**: All "destructive" actions (deletes, sensitive writes) are intercepted and require explicit user approval.
4.  **Responsive Timeouts**: Every tool execution and network fetch is wrapped in an `AbortSignal.timeout` to prevent the system from hanging on unresponsive external services.
5.  **Telemetry-Driven Observability**: The **Trace Mission Control** UI provides real-time visualization of tool latencies, success rates, and execution waterfalls.
