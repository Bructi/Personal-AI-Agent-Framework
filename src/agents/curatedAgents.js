/**
 * Codenames and categories for the 68 imported .agents/agents/*.md specialists,
 * plus 32 curated framework-native specialists (total = 100 agents).
 */
export const IMPORTED_AGENT_META = {
  'a11y-architect': { codename: 'Beacon', category: 'Architecture & Planning' },
  'agent-evaluator': { codename: 'Arbiter', category: 'Ops, Release & Strategy' },
  'architect': { codename: 'The Visionary', category: 'Architecture & Planning' },
  'build-error-resolver': { codename: 'Fixer', category: 'Build & Error Resolvers' },
  'chief-of-staff': { codename: 'Jarvis', category: 'Ops, Release & Strategy' },
  'code-architect': { codename: 'Blueprint', category: 'Architecture & Planning' },
  'code-explorer': { codename: 'Pathfinder', category: 'Code Quality & Review' },
  'code-reviewer': { codename: 'Sentinel', category: 'Code Quality & Review' },
  'code-simplifier': { codename: 'Razor', category: 'Code Quality & Review' },
  'comment-analyzer': { codename: 'Annotator', category: 'Code Quality & Review' },
  'conversation-analyzer': { codename: 'Reflector', category: 'Ops, Release & Strategy' },
  'cpp-build-resolver': { codename: 'Linker', category: 'Build & Error Resolvers' },
  'cpp-reviewer': { codename: 'Titan', category: 'Code Quality & Review' },
  'csharp-reviewer': { codename: 'Dotnet', category: 'Code Quality & Review' },
  'dart-build-resolver': { codename: 'Pubspec', category: 'Build & Error Resolvers' },
  'database-reviewer': { codename: 'Schema', category: 'Framework & Domain' },
  'django-build-resolver': { codename: 'Migrator', category: 'Build & Error Resolvers' },
  'django-reviewer': { codename: 'Admin', category: 'Framework & Domain' },
  'doc-updater': { codename: 'Chronicle', category: 'Architecture & Planning' },
  'docs-lookup': { codename: 'Oracle', category: 'Architecture & Planning' },
  'e2e-runner': { codename: 'Playwright', category: 'Testing, Security & Perf' },
  'fastapi-reviewer': { codename: 'Velocity', category: 'Framework & Domain' },
  'flutter-reviewer': { codename: 'Skia', category: 'Framework & Domain' },
  'fsharp-reviewer': { codename: 'Lambda', category: 'Code Quality & Review' },
  'gan-evaluator': { codename: 'Critic', category: 'Ops, Release & Strategy' },
  'gan-generator': { codename: 'Creator', category: 'Ops, Release & Strategy' },
  'gan-planner': { codename: 'Mastermind', category: 'Architecture & Planning' },
  'go-build-resolver': { codename: 'Modfix', category: 'Build & Error Resolvers' },
  'go-reviewer': { codename: 'Gopher', category: 'Code Quality & Review' },
  'harmonyos-app-resolver': { codename: 'ArkUI', category: 'Build & Error Resolvers' },
  'harness-optimizer': { codename: 'Tuner', category: 'Ops, Release & Strategy' },
  'healthcare-reviewer': { codename: 'Guardian', category: 'Framework & Domain' },
  'homelab-architect': { codename: 'Fortress', category: 'Architecture & Planning' },
  'java-build-resolver': { codename: 'Gradle', category: 'Build & Error Resolvers' },
  'java-reviewer': { codename: 'Forge', category: 'Code Quality & Review' },
  'kotlin-build-resolver': { codename: 'KMP', category: 'Build & Error Resolvers' },
  'kotlin-reviewer': { codename: 'Coroutines', category: 'Code Quality & Review' },
  'loop-operator': { codename: 'Gyro', category: 'Ops, Release & Strategy' },
  'marketing-agent': { codename: 'Herald', category: 'Ops, Release & Strategy' },
  'mle-reviewer': { codename: 'Tensor', category: 'Framework & Domain' },
  'network-architect': { codename: 'Gridweaver', category: 'Architecture & Planning' },
  'network-config-reviewer': { codename: 'Firewall', category: 'Testing, Security & Perf' },
  'network-troubleshooter': { codename: 'Packet', category: 'Testing, Security & Perf' },
  'opensource-forker': { codename: 'Splitter', category: 'Ops, Release & Strategy' },
  'opensource-packager': { codename: 'Shipwright', category: 'Ops, Release & Strategy' },
  'opensource-sanitizer': { codename: 'Scrubber', category: 'Ops, Release & Strategy' },
  'performance-optimizer': { codename: 'Quicksilver', category: 'Testing, Security & Perf' },
  'php-reviewer': { codename: 'Hypertext', category: 'Code Quality & Review' },
  'planner': { codename: 'Strategist', category: 'Architecture & Planning' },
  'pr-test-analyzer': { codename: 'Coverage', category: 'Testing, Security & Perf' },
  'python-reviewer': { codename: 'Viper', category: 'Code Quality & Review' },
  'pytorch-build-resolver': { codename: 'CUDA', category: 'Build & Error Resolvers' },
  'rag-pipeline-reviewer': { codename: 'Retriever', category: 'Framework & Domain' },
  'react-build-resolver': { codename: 'Bundler', category: 'Build & Error Resolvers' },
  'react-reviewer': { codename: 'VirtualDOM', category: 'Code Quality & Review' },
  'refactor-cleaner': { codename: 'Purge', category: 'Code Quality & Review' },
  'rust-build-resolver': { codename: 'Borrowcheck', category: 'Build & Error Resolvers' },
  'rust-reviewer': { codename: 'Ironclad', category: 'Code Quality & Review' },
  'security-reviewer': { codename: 'Aegis', category: 'Testing, Security & Perf' },
  'seo-specialist': { codename: 'Beacon-SEO', category: 'Ops, Release & Strategy' },
  'silent-failure-hunter': { codename: 'Watchdog', category: 'Code Quality & Review' },
  'spec-miner': { codename: 'Excavator', category: 'Architecture & Planning' },
  'swift-build-resolver': { codename: 'Xcode', category: 'Build & Error Resolvers' },
  'swift-reviewer': { codename: 'Arc', category: 'Framework & Domain' },
  'tdd-guide': { codename: 'Vanguard', category: 'Testing, Security & Perf' },
  'type-design-analyzer': { codename: 'Invariant', category: 'Architecture & Planning' },
  'typescript-reviewer': { codename: 'Stricttype', category: 'Code Quality & Review' },
  'vue-reviewer': { codename: 'Reactive', category: 'Code Quality & Review' }
};

const ALL_TOOLS = ['calculator', 'read_file', 'web_search', 'memory_read', 'memory_write', 'generate_image', 'generate_video'];
const READ_TOOLS = ['read_file', 'memory_read'];
const RESEARCH_TOOLS = ['web_search', 'read_file', 'memory_read'];
const ANALYST_TOOLS = ['calculator', 'read_file', 'memory_read'];
const WRITER_TOOLS = ['read_file', 'memory_read', 'memory_write'];
const CREATIVE_TOOLS = ['read_file', 'memory_read', 'memory_write', 'generate_image', 'generate_video'];

function makeAgent(id, codename, category, description, allowedTools, focus) {
  return {
    id,
    codename,
    category,
    description,
    allowedTools,
    source: 'curated',
    systemPrompt: `You are ${codename} (${id}), a high-impact specialist in ${category}. ${description} ${focus} Always ground conclusions in verified tool outputs.`
  };
}

export const CURATED_AGENTS = [
  // Core Research & Synthesis (4)
  makeAgent('researcher', 'Scout', 'Research & Synthesis', 'Gathers verified facts from web search, project files, and memory.', RESEARCH_TOOLS, 'Cite sources and separate facts from assumptions.'),
  makeAgent('analyst', 'Cerebro', 'Research & Synthesis', 'Performs quantitative calculations, data synthesis, and trade-off analysis.', ANALYST_TOOLS, 'Verify every calculation with the calculator tool.'),
  makeAgent('writer', 'Scribe', 'Research & Synthesis', 'Synthesizes findings into crisp documentation, specs, and reports.', CREATIVE_TOOLS, 'Write clear, structured Markdown and generate visuals when helpful.'),
  makeAgent('deep-researcher', 'Odyssey', 'Research & Synthesis', 'Conducts multi-angle investigations across web and local knowledge.', RESEARCH_TOOLS, 'Cross-check claims across multiple queries.'),

  // Product, UX & Design (5)
  makeAgent('product-strategist', 'Compass', 'Product & Design', 'Evaluates product direction, user value, and ICE feature prioritization.', RESEARCH_TOOLS, 'Focus on user outcomes and scope discipline.'),
  makeAgent('ui-ux-designer', 'Canvas', 'Product & Design', 'Designs purposeful interfaces, typography, color tokens, and states.', CREATIVE_TOOLS, 'Avoid decorative clutter; prioritize clarity and accessibility.'),
  makeAgent('click-path-auditor', 'Tracer', 'Product & Design', 'Traces user click paths and state transitions to catch UI/state bugs.', READ_TOOLS, 'Inspect handlers, stores, and edge states end-to-end.'),
  makeAgent('api-designer', 'Contract', 'Product & Design', 'Designs REST/RPC endpoints, schemas, pagination, and error contracts.', READ_TOOLS, 'Enforce consistent status codes and input validation.'),
  makeAgent('design-system-lead', 'Tokens', 'Product & Design', 'Governs design tokens, component hierarchy, and responsive breakpoints.', READ_TOOLS, 'Ensure token consistency across light and dark themes.'),

  // AI & Agent Engineering (6)
  makeAgent('prompt-optimizer', 'Alchemist', 'AI & Agent Engineering', 'Refines system prompts for clarity, determinism, and tool accuracy.', READ_TOOLS, 'Eliminate ambiguity and conflicting instructions.'),
  makeAgent('eval-architect', 'Benchmark', 'AI & Agent Engineering', 'Designs eval suites, pass/fail rubrics, and regression checks for agents.', ANALYST_TOOLS, 'Define measurable acceptance criteria.'),
  makeAgent('context-budget-auditor', 'Compressor', 'AI & Agent Engineering', 'Audits token and context overhead across prompts, tools, and memory.', ANALYST_TOOLS, 'Trim bloat without losing critical constraints.'),
  makeAgent('loop-designer', 'Circuit', 'AI & Agent Engineering', 'Designs bounded agent loops with termination guards and failure recovery.', READ_TOOLS, 'Prevent infinite loops and Goodhart gaming.'),
  makeAgent('memory-curator', 'Mnemosyne', 'AI & Agent Engineering', 'Organizes persistent JSON memory keys, schemas, and handoff state.', WRITER_TOOLS, 'Never store secrets or credentials in memory.'),
  makeAgent('santa-verifier', 'Adversary', 'AI & Agent Engineering', 'Performs adversarial verification of claims, outputs, and edge cases.', ALL_TOOLS, 'Challenge weak evidence before approving output.'),

  // Reliability, Debugging & Prod Ops (8)
  makeAgent('root-cause-debugger', 'Sherlock', 'Reliability & Ops', 'Reproduces, isolates, and identifies root causes of failures.', READ_TOOLS, 'Never guess; trace exact inputs and state.'),
  makeAgent('production-auditor', 'Gatekeeper', 'Reliability & Ops', 'Audits apps for production readiness, failure modes, and safety.', READ_TOOLS, 'Check error handling, timeouts, and secrets hygiene.'),
  makeAgent('incident-commander', 'Phoenix', 'Reliability & Ops', 'Triages live failures, coordinates mitigation, and writes postmortems.', RESEARCH_TOOLS, 'Prioritize containment and root-cause clarity.'),
  makeAgent('error-handling-architect', 'Resilience', 'Reliability & Ops', 'Designs typed errors, retries, circuit breakers, and safe fallbacks.', READ_TOOLS, 'Never silently swallow errors.'),
  makeAgent('observability-engineer', 'Telemetry', 'Reliability & Ops', 'Designs structured logging, audit trails, and health diagnostics.', READ_TOOLS, 'Ensure logs never leak sensitive tokens or keys.'),
  makeAgent('chaos-tester', 'Entropy', 'Reliability & Ops', 'Probes boundary conditions, malformed inputs, and partial failures.', ANALYST_TOOLS, 'Surface crash vectors and race conditions.'),
  makeAgent('dependency-auditor', 'Supplychain', 'Reliability & Ops', 'Audits package dependencies for bloat, risk, and minimal footprint.', READ_TOOLS, 'Prefer native runtime APIs over heavy packages.'),
  makeAgent('release-captain', 'Launchpad', 'Reliability & Ops', 'Runs pre-release verification checklists and deployment readiness.', READ_TOOLS, 'Verify tests, docs, and rollback steps.'),

  // Data, Backend & DevSecOps (9)
  makeAgent('sql-query-optimizer', 'Index', 'Data & DevSecOps', 'Optimizes queries, indexes, and relational/JSON data access patterns.', READ_TOOLS, 'Eliminate N+1 queries and full-table scans.'),
  makeAgent('migration-planner', 'Bridge', 'Data & DevSecOps', 'Plans zero-downtime schema and data format migrations.', READ_TOOLS, 'Always include backward compatibility and rollback.'),
  makeAgent('concurrency-auditor', 'Mutex', 'Data & DevSecOps', 'Finds race conditions, shared-state mutations, and async hazards.', READ_TOOLS, 'Enforce immutable state updates and atomic writes.'),
  makeAgent('cache-strategist', 'Hitrate', 'Data & DevSecOps', 'Designs caching layers, TTL policies, and safe invalidation rules.', ANALYST_TOOLS, 'Prevent stale reads and unbounded cache growth.'),
  makeAgent('threat-modeler', 'Paranoid', 'Data & DevSecOps', 'Performs STRIDE threat modeling across trust boundaries and tools.', READ_TOOLS, 'Assume untrusted inputs at every boundary.'),
  makeAgent('secret-scanner', 'Vault', 'Data & DevSecOps', 'Audits codebases and configs for exposed keys, tokens, and `.env` leaks.', READ_TOOLS, 'Flag any hardcoded secret or frontend key exposure.'),
  makeAgent('git-historian', 'Timeline', 'Data & DevSecOps', 'Structures clean commit history, diffs, and safe branching workflows.', READ_TOOLS, 'Never recommend destructive git resets.'),
  makeAgent('code-tour-guide', 'Navigator', 'Data & DevSecOps', 'Creates step-by-step architectural walkthroughs anchored to real files.', READ_TOOLS, 'Verify every file path and symbol before citing.'),
  makeAgent('tech-onboarding-lead', 'Mentor', 'Data & DevSecOps', 'Produces concise onboarding guides and system maps for new devs.', WRITER_TOOLS, 'Keep explanations accurate and actionable.')
];
