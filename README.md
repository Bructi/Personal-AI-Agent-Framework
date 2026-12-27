<div align="center">

<img src="public/favicon.png" alt="Personal AI Agent Framework Mascot" width="112" height="112" />

# Personal AI Agent Framework

### _Your pocket-sized, zero-bloat AI Agent OS — 200 Hero Specialists, 100 Connectors & Multi-Agent Orchestration in Plain JavaScript._

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/Runtime%20Dependencies-0-cc785c?style=for-the-badge)](package.json)
[![Agents](https://img.shields.io/badge/Hero%20Agents-200-5e6ad2?style=for-the-badge)](src/agents/catalog.js)
[![Connectors](https://img.shields.io/badge/Connectors-100-181715?style=for-the-badge)](src/connectors/catalog.js)
[![Tests](https://img.shields.io/badge/Tests-36%20Passing-27a644?style=for-the-badge)](tests/)

[Why This Exists](#-why-personal-ai-agent-framework) • [Superpowers](#-superpowers-at-a-glance) • [Step-by-Step Setup](#-step-by-step-quick-start) • [How to Use](#-step-by-step-usage-guide) • [Architecture](#-architecture)

</div>

---

## ✨ Why Personal AI Agent Framework?

Tired of heavyweight AI frameworks that demand **Docker containers, MongoDB clusters, TypeScript build steps, local GPUs, and 500MB of `node_modules`** just to run one tool call?

Meet a **fast, hackable, adorable AI Agent Studio** built purely on **Node.js built-ins**:

| Traditional Agent Stacks                           | Personal AI Agent Framework                                                     |
| :------------------------------------------------- | :------------------------------------------------------------------------------ |
| Heavyweight frameworks & dozens of transitive deps | **0 external runtime dependencies** (native `fetch`, `http`, `fs`, `node:test`) |
| Complex local LLM / Docker / DB setup              | **Runs in 5 seconds** with plain JSON file memory (`data/`)                     |
| One generic chatbot                                | **200 Hero-Codenamed Specialists** + **Multi-Agent Manager**                    |
| Hardcoded integrations                             | **100 Toggleable Connectors** with zero-restart UI key config                   |
| Plain text walls                                   | **Markdown + KaTeX Math + Auto-Sanitized Mermaid + Inline Image/Video/Audio**   |

---

## 🚀 Superpowers at a Glance

### 🦸 200 Hero-Codenamed Specialist Agents

Browse, search, and summon **200 specialists** from the **Agents (200)** modal—or let the **Multi-Agent Manager** discover and delegate to the right specialist automatically:

| Squad                       | Sample Heroes                                                      | Superpower                                                    |
| :-------------------------- | :----------------------------------------------------------------- | :------------------------------------------------------------ |
| **Architecture & Planning** | _The Visionary_ (`architect`), _Blueprint_, _Strategist_           | System design, scalability trade-offs, PRD/architecture specs |
| **Security & AppSec**       | _Aegis_ (`security-reviewer`), _Paranoid_, _Vault_, _Sanitizer_    | Threat modeling, XSS/CSRF/SSRF checks, secret hygiene         |
| **Research & Analysis**     | _Scout_ (`researcher`), _Cerebro_ (`analyst`), _Scribe_ (`writer`) | Grounded web search, verified math, crisp synthesis           |
| **Cloud, DevOps & Data**    | _Helicarrier_ (`kubernetes-architect`), _Tesseract_, _Index_       | K8s, Docker, Terraform, SQL optimization, migrations          |
| **AI, QA & Product**        | _Alchemist_, _Benchmark_, _Breaker_, _Canvas_, _Hammer_            | Prompt tuning, evals, red-teaming, UI/UX, load testing        |

### 🔌 100 Plug-and-Play Connectors

Toggle integrations live in **Connectors (100)**—only enabled connectors load into the agent's context:

- **Zero-Key Ready Out of the Box**: `Context7` (live library docs), `GitHub` (public repo search & issues), `Wikipedia`, `arXiv`, `Hacker News`, `npm`, `PyPI`, `Crates.io`, `Docker Hub`, `Open-Meteo`, `REST Countries`, `Frankfurter FX`, `CoinGecko`, `Open Library`, `PubMed`, `CrossRef`, `Hugging Face Hub`, `Reddit`, plus **shared/public Google Docs & Sheets**.
- **Google Workspace Ready**: **Gmail** (`gmail_search` with subject, sender, date & snippet), **Google Calendar**, **Google Drive**, **Docs**, **Sheets**, and **Slides**—connectable with a 1-click OAuth or free **Google OAuth Playground** token right inside the UI.
- **Full SaaS & Cloud Stack**: `Slack`, `Notion`, `Supabase`, `Figma`, `Atlassian`, `Shopify`, `ElevenLabs`, `Canva`, `Microsoft 365`, `Vercel`, `Cloudflare`, `Linear`, `Sentry`, `Stripe`, `PostHog`, and 70+ more.

### 🎨 Studio-Grade Web Interface

- **Dual Themes**: **Editorial Light** (warm `#faf9f5` canvas + dark `#181715` inspector) and **Linear Dark** (`#010102` + `#5e6ad2`), saved in `localStorage`.
- **Resizable & Hideable Inspector**: Drag the divider or click **Hide Inspector** (Copilot-style) to inspect **Tool Trace**, **JSON Memory**, and **Audit Logs**.
- **Persistent Conversations**: Every chat is saved as JSON in `data/conversations/` and auto-restored on reload, with a **History** modal to jump back to any session.
- **Rich Rendering**: GFM **Markdown**, **KaTeX** equations (`$...$`, `$$...$$`), auto-sanitized **Mermaid** diagrams, and inline **Images / MP4 Videos / MP3 Audio**.

### 🛡️ Built-In Safety & Resilience

- **No Frontend Secrets**: API keys stay in `.env` or server-side `data/connectors/secrets.json` (gitignored).
- **Approval Gate**: Destructive actions (overwriting/deleting memory, creating GitHub issues, posting Slack messages, creating calendar events) pause for explicit **Approve / Reject** confirmation.
- **Sandboxed File Reader**: Blocks path traversal, symlink escapes, and `.env` files.
- **503/429 Auto-Retry & Fallback**: Exponential backoff retry + automatic Gemini model failover (`gemini-2.5-flash` → `gemini-3.0-flash` → `gemini-2.5-flash-lite`).

---

## 🛠️ Step-by-Step Quick Start

### Step 1: Clone the Repository

```bash
git clone https://github.com/Bructi/Personal-AI-Agent-Framework.git
cd Personal-AI-Agent-Framework
```

### Step 2: Configure Environment Variables

```bash
cp .env.example .env
```

Open `.env` and add your keys:

```env
LLM_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key
SEARCH_API_KEY=your_tavily_or_brave_key   # optional, for web_search
```

_(Supports `openai` / OpenAI-compatible endpoints too—just set `LLM_PROVIDER=openai`, `LLM_API_KEY`, and `LLM_BASE_URL`.)_

### Step 3: Install Dev Tooling (Optional `nodemon` Auto-Reload)

```bash
npm install
```

_(Zero runtime dependencies are installed—only `nodemon` as a `devDependency` for auto-restart on code edits.)_

### Step 4: Start the Server

```bash
npm run dev    # auto-restarts on src/ and .env changes via nodemon
# or: npm start
```

### Step 5: Open the Web Studio

Open **`http://localhost:3000`** in your browser!

---

## 🎯 Step-by-Step Usage Guide

1. **Try Single-Agent Mode**:
   Click a starter prompt or ask:
   > _"Use Context7 to show me the latest Tailwind CSS v4 setup with Vite."_
2. **Summon Any of the 200 Specialists**:
   Click **Agents (200)** → search `Aegis` (`security-reviewer`) or `The Visionary` (`architect`) → ask it to audit `src/server.js`.
3. **Run Multi-Agent Orchestration**:
   Switch the topbar toggle to **Multi-Agent** and ask:
   > _"Find the best specialists to research Node.js 24 features, analyze performance gains, and draw a Mermaid flowchart of `src/agent/agent.js`."_
4. **Connect Google Workspace (Zero Cloud Setup)**:
   Click **Connectors (100)** → click **Get Free Token** (opens Google OAuth 2.0 Playground) → authorize Drive/Docs/Sheets/Gmail/Calendar → exchange for Access Token → paste into the **Google** bar and click **Connect**.
5. **Generate Media**:
   Ask the assistant or `Canvas` (`ui-ux-designer`) to generate an image or short MP4 clip—it renders inline with a download link.

---

## 🧩 Architecture

```mermaid
flowchart LR
  UI["Web Studio (public/)"] --> Server["Node HTTP Server (src/server.js)"]
  Server --> Agent["Agent Loop (src/agent/agent.js)"]
  Server --> Manager["Multi-Agent Manager (src/multiagent/manager.js)"]
  Agent --> LLM["LLM Providers (Gemini / OpenAI / Mock)"]
  Agent --> Tools["Tool Registry + Approval Gate"]
  Agent --> Connectors["100 Connectors + Google OAuth"]
  Agent --> Memory["JSON Store (Conversations, KV, Audit Logs)"]
```

---

## 📁 Project Structure

```text
public/                  # Web UI (HTML, themes, app.js, Mermaid sanitizer, favicon.png)
src/
  config.js              # Environment config & safe defaults
  index.js               # Public library exports
  server.js              # HTTP server, /api/* routes, /media/* serving
  agent/agent.js         # Reusable Agent class & bounded execution loop
  agents/                # 200-agent catalog & loader
  connectors/            # 100-connector registry, catalog & Google OAuth helper
  llm/provider.js        # Gemini (with 503/429 retry + fallback), OpenAI, Mock providers
  memory/jsonMemory.js   # JSON conversations, KV memory & JSONL audit logs
  multiagent/manager.js  # Manager orchestrating the 200-agent roster
  tools/                 # Calculator, File Reader, Web Search, Memory, Image & Video
tests/                   # 36 unit & integration tests (node:test)
docs/                    # PRD & Architecture docs
```

---

## 🧪 Testing

```bash
npm test
npm run test:coverage
```

All **36 tests across 14 suites** run natively on Node's built-in test runner (`node --test`).
