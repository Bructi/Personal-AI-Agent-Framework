import crypto from 'node:crypto';
import { Agent } from '../agent/agent.js';
import { ToolRegistry } from '../tools/registry.js';
import { loadAgentCatalog, searchAgentCatalog, getAgentFromCatalog } from '../agents/catalog.js';

const SPECIALIST_PROMPTS = {
  researcher: [
    'You are the Researcher specialist.',
    'Gather accurate facts using web_search, read_file, and memory_read.',
    'Return concise, source-grounded findings.'
  ].join(' '),
  analyst: [
    'You are the Analyst specialist.',
    'Analyze data, perform calculations with calculator, inspect files or memory, and provide structured insights.'
  ].join(' '),
  writer: [
    'You are the Writer specialist.',
    'Synthesize provided research and analysis into clear, well-structured prose or reports.'
  ].join(' ')
};

export function createSpecialistAgents({
  llmProvider,
  toolRegistry,
  memoryStore = null,
  maxSteps = 6
}) {
  return {
    researcher: new Agent({
      name: 'researcher',
      systemPrompt: SPECIALIST_PROMPTS.researcher,
      llmProvider,
      toolRegistry,
      memoryStore,
      allowedTools: ['web_search', 'read_file', 'memory_read'],
      maxSteps
    }),
    analyst: new Agent({
      name: 'analyst',
      systemPrompt: SPECIALIST_PROMPTS.analyst,
      llmProvider,
      toolRegistry,
      memoryStore,
      allowedTools: ['calculator', 'read_file', 'memory_read'],
      maxSteps
    }),
    writer: new Agent({
      name: 'writer',
      systemPrompt: SPECIALIST_PROMPTS.writer,
      llmProvider,
      toolRegistry,
      memoryStore,
      allowedTools: ['memory_read', 'memory_write'],
      maxSteps
    })
  };
}

/**
 * Creates a Manager Agent that orchestrates the 100-agent specialist roster.
 */
export function createManagerAgent({
  llmProvider,
  baseToolRegistry,
  memoryStore = null,
  maxSteps = 10,
  specialists = null,
  catalog = loadAgentCatalog()
}) {
  const specialistMaxSteps = Math.max(4, Math.floor(maxSteps / 2));
  const team = specialists ?? createSpecialistAgents({
    llmProvider,
    toolRegistry: baseToolRegistry,
    memoryStore,
    maxSteps: specialistMaxSteps
  });

  const managerRegistry = new ToolRegistry({ memoryStore });
  const memoryRead = baseToolRegistry.get('memory_read');
  if (memoryRead) {
    managerRegistry.register(memoryRead);
  }

  managerRegistry.register({
    name: 'search_agents',
    description: 'Search the 200-agent specialist roster by keyword or category to find the best specialist ID.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional keyword (e.g., "security", "rust", "database")' },
        category: { type: 'string', description: 'Optional category filter' }
      },
      required: []
    },
    destructive: false,
    async execute({ query = '', category = '' } = {}) {
      const matches = searchAgentCatalog(catalog, { query, category }).slice(0, 15);
      return {
        totalCatalogSize: catalog.length,
        matches: matches.map((a) => ({
          id: a.id,
          codename: a.codename,
          category: a.category,
          description: a.description
        }))
      };
    }
  });

  managerRegistry.register({
    name: 'delegate_task',
    description: 'Delegate a focused subtask to any specialist agent by ID (e.g., researcher, analyst, writer, architect, security-reviewer). Use search_agents to discover more.',
    parameters: {
      type: 'object',
      properties: {
        specialist: {
          type: 'string',
          description: 'Specialist agent ID (e.g., "researcher", "analyst", "writer", "security-reviewer", "architect")'
        },
        task: {
          type: 'string',
          description: 'Clear task instructions for the specialist'
        },
        context: {
          type: 'string',
          description: 'Optional background context or prior findings to pass to the specialist'
        }
      },
      required: ['specialist', 'task']
    },
    destructive: false,
    async execute({ specialist, task, context: taskContext = '' }, execContext = {}) {
      let target = team[specialist];
      if (!target) {
        const entry = getAgentFromCatalog(catalog, specialist);
        if (!entry) {
          throw new Error(`Unknown specialist: "${specialist}". Use search_agents to find valid agent IDs.`);
        }
        target = new Agent({
          name: entry.id,
          systemPrompt: entry.systemPrompt,
          llmProvider,
          toolRegistry: baseToolRegistry,
          memoryStore,
          allowedTools: entry.allowedTools,
          maxSteps: specialistMaxSteps
        });
      }

      const prompt = taskContext ? `${task}\n\nContext:\n${taskContext}` : task;
      const subConvId = `${execContext.conversationId ?? 'session'}_${specialist}_${crypto.randomUUID().slice(0, 8)}`;
      const result = await target.run(prompt, { conversationId: subConvId });

      return {
        specialist,
        status: result.status,
        answer: result.answer,
        steps: result.steps,
        toolCalls: result.toolCalls
      };
    }
  });

  return new Agent({
    name: 'manager',
    systemPrompt: [
      'You are the Manager Agent orchestrating a 200-agent specialist roster.',
      'For simple research/math/writing tasks, you can delegate directly to researcher, analyst, or writer.',
      'For specialized engineering, security, architecture, or ops tasks, call search_agents first to pick the best specialist ID, then delegate_task.',
      'Synthesize specialist outputs into a clear, verified final response.'
    ].join(' '),
    llmProvider,
    toolRegistry: managerRegistry,
    memoryStore,
    maxSteps
  });
}
