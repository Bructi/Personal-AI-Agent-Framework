<div align="center">

<img src="public/favicon.png" alt="Personal AI Agent Framework Mascot" width="96" height="96" />

# Personal AI Agent Framework

**A lightweight, zero-bloat AI Agent OS in plain JavaScript & Node.js** — featuring **200 specialist agents**, **100 plug-and-play connectors**, **multi-agent orchestration**, and a **Claude + Linear-inspired web studio**.

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=node.js&logoColor=white)
![Dependencies](https://img.shields.io/badge/Runtime%20Dependencies-0-cc785c?style=flat-square)
![Agents](https://img.shields.io/badge/Specialist%20Agents-200-5e6ad2?style=flat-square)
![Connectors](https://img.shields.io/badge/Connectors-100-181715?style=flat-square)
![Tests](https://img.shields.io/badge/Tests-36%20Passing-27a644?style=flat-square)

</div>

---

## Why Personal AI Agent Framework?

Most agent frameworks pull in hundreds of megabytes of dependencies, require TypeScript build pipelines, Docker, or local GPU setups before you can send a single prompt.

**Personal AI Agent Framework** gives you a complete, hackable **AI Agent Workbench** out of the box:
- **Zero external runtime dependencies** — powered by native Node.js (`fetch`, `node:http`, `fs/promises`, `node:test`).
- **No Docker, No MongoDB, No TypeScript, No Local LLMs** — runs in seconds on any machine with Node.js 20+.
- **Your keys stay yours** — all API keys live strictly in `.env` or server-side `data/connectors/secrets.json`, never exposed to the browser.

---

## What's Inside

### 200 Hero-Codenamed Specialist Agents
Switch between **Default Assistant** or any of **200 specialist agents** (searchable by codename, ID, or category in the **Agents (200)** modal), or let the **Multi-Agent Manager** automatically discover and delegate subtasks via `search_agents` + `delegate_task`:
- **68 Imported Engineering & Review Specialists** (from `.agents/agents/`)
- **132 Curated & Expansion Specialists** across Cloud & Infra, AI & Multimodal, Cybersecurity, Frontend/Mobile, Backend & Distributed Systems, Data & Analytics, DevTooling, QA, and Product/Growth.

### 100 Plug-and-Play Connectors
Open **Connectors (100)** in the UI to toggle integrations on/off or configure credentials without restarting:
- **Works Immediately (Zero Key)**: `Context7` (live library docs), `GitHub` (public repo search & issues), `Wikipedia`, `arXiv`, `Hacker News`, `npm Registry`, `PyPI`, `Crates.io`, `Docker Hub`, `Open-Meteo`, `REST Countries`, `Frankfurter FX`, `CoinGecko`, `Open Library`, `PubMed`, `CrossRef`, `Hugging Face Hub`, `Reddit`, and shared/public **Google Docs & Sheets**.
- **Google Workspace Ready**: Connect **Gmail** (`gmail_search` with subject, sender, date & snippet), **Google Calendar**, **Google Drive**, **Docs**, **Sheets**, and **Slides** via 1-click OAuth or Google OAuth Playground token.
- **Full SaaS & Dev Stack**: `Slack`, `Notion`, `Supabase`, `Figma`, `Atlassian`, `Shopify`, `ElevenLabs`, `Canva`, `Microsoft 365`, `Vercel`, `Cloudflare`, `Linear`, `Sentry`, `Stripe`, `PostHog`, and 70+ more.

### Built-In Core Tools & Media Generation
- **Calculator**: Safe recursive-descent math parser (no `eval()`).
- **Sandboxed File Reader**: Reads project files while blocking path traversal, symlink escapes, and `.env` secrets.
- **Web Search**: Tavily & Brave Search API support.
- **Persistent JSON Memory**: Key-value store + conversation history auto-saved in `data/` and restored across page reloads.
- **Image & Video Generation**: `generate_image` (Gemini Imagen / Pollinations) and `generate_video` (Google Veo / local `ffmpeg` motion synthesis) rendered inline in chat.

### Studio-Grade Web Interface
- **Dual Themes**: **Editorial Light** (warm canvas + dark inspector) and **Linear Dark** (`#010102` + `#5e6ad2`), persisted in `localStorage`.
- **Rich Output**: Sanitized GFM **Markdown**, **KaTeX** math (`$...$`, `$$...$$`), and auto-sanitized **Mermaid** diagrams.
- **Resizable & Hideable Inspector**: Drag the splitter or toggle **Hide Inspector** to inspect **Tool Trace**, **JSON Memory**, and **Audit Logs**.
- **Human-in-the-Loop Safety**: Destructive actions (memory overwrites/deletes, creating GitHub issues, posting Slack messages, creating calendar events) pause and require explicit **Approve / Reject** confirmation.

---

## Architecture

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

## Quick Start

1. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Set `LLM_PROVIDER=gemini` (or `openai`), your `GEMINI_API_KEY` (or `LLM_API_KEY`), and optionally `SEARCH_API_KEY`.

2. **Install dev tooling (optional `nodemon` for auto-reload)**:
   ```bash
   npm install
   ```

3. **Run the server**:
   ```bash
   npm run dev   # auto-restarts on src/ and .env changes via nodemon
   # or: npm start
   ```

4. **Open the Web Studio**:
   Visit `http://localhost:3000`.

---

## Project Structure

```text
public/                  # Web UI (HTML, CSS themes, app.js, Mermaid sanitizer, favicon.png)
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

## Testing

```bash
npm test
npm run test:coverage
```
