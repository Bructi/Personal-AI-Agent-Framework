/**
 * Tool Registry with schema metadata, approval gating, and audit logging.
 */
export class ToolRegistry {
  constructor({ memoryStore = null } = {}) {
    this.tools = new Map();
    this.memoryStore = memoryStore;
  }

  register(tool) {
    if (!tool || typeof tool.name !== 'string' || !tool.name.trim()) {
      throw new Error('Tool must have a valid non-empty name');
    }
    if (typeof tool.execute !== 'function') {
      throw new Error(`Tool "${tool.name}" must provide an execute() function`);
    }
    this.tools.set(tool.name, {
      name: tool.name,
      description: tool.description ?? '',
      parameters: tool.parameters ?? { type: 'object', properties: {} },
      destructive: tool.destructive ?? false,
      execute: tool.execute
    });
    return this;
  }

  has(name) {
    return this.tools.has(name);
  }

  get(name) {
    return this.tools.get(name) ?? null;
  }

  listDefinitions(allowedNames = null) {
    const defs = [];
    for (const tool of this.tools.values()) {
      if (allowedNames && !allowedNames.includes(tool.name)) {
        continue;
      }
      defs.push({
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters
      });
    }
    return defs;
  }

  async isDestructive(tool, args, context) {
    if (typeof tool.destructive === 'function') {
      return Boolean(await tool.destructive(args, context));
    }
    return Boolean(tool.destructive);
  }

  async execute(name, args = {}, context = {}) {
    const tool = this.tools.get(name);
    if (!tool) {
      const errorMsg = `Unknown tool: "${name}"`;
      await this.#log(context, name, args, 'error', { error: errorMsg });
      return { ok: false, error: errorMsg };
    }

    const needsApproval = !context.approved && (await this.isDestructive(tool, args, context));
    if (needsApproval) {
      await this.#log(context, name, args, 'approval_required', {
        reason: 'Destructive action requires explicit user approval'
      });
      return {
        ok: false,
        requiresApproval: true,
        toolName: name,
        arguments: args,
        reason: `Tool "${name}" requires approval before executing a destructive action.`
      };
    }

    try {
      const result = await tool.execute(args, context);
      await this.#log(context, name, args, 'success', result);
      return { ok: true, result };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      await this.#log(context, name, args, 'error', { error: errorMsg });
      return { ok: false, error: errorMsg };
    }
  }

  async #log(context, toolName, args, status, outcome) {
    if (!this.memoryStore) return;
    await this.memoryStore.appendToolLog({
      agentName: context.agentName ?? 'agent',
      conversationId: context.conversationId ?? null,
      toolName,
      arguments: args,
      status,
      outcome
    });
  }
}
