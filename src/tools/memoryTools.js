/**
 * Creates JSON persistent memory tools (read, write, delete).
 * Overwriting an existing key or deleting a key is flagged as destructive
 * so the approval gate intercepts it unless explicitly approved.
 */
export function createMemoryTools(memoryStore) {
  const memoryRead = {
    name: 'memory_read',
    description: 'Read a specific key from persistent JSON memory, or list all keys if key is omitted.',
    parameters: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description: 'Optional key to look up. Omit to list all stored keys.'
        }
      },
      required: []
    },
    destructive: false,
    async execute({ key } = {}) {
      if (!key) {
        const all = await memoryStore.getAllMemory();
        return { keys: Object.keys(all), count: Object.keys(all).length };
      }
      const entry = await memoryStore.getMemoryKey(key);
      return { key, found: entry !== null, entry };
    }
  };

  const memoryWrite = {
    name: 'memory_write',
    description: 'Write a key-value entry to persistent JSON memory. Overwriting an existing key requires approval.',
    parameters: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Memory key name' },
        value: { type: 'string', description: 'Value to store (plain text or JSON-encoded string)' }
      },
      required: ['key', 'value']
    },
    destructive: async ({ key }) => {
      if (!key) return false;
      const existing = await memoryStore.getMemoryKey(key);
      return existing !== null;
    },
    async execute({ key, value }) {
      return memoryStore.setMemoryKey(key, value);
    }
  };

  const memoryDelete = {
    name: 'memory_delete',
    description: 'Delete a key from persistent JSON memory (destructive, requires approval).',
    parameters: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Memory key to delete' }
      },
      required: ['key']
    },
    destructive: true,
    async execute({ key }) {
      return memoryStore.deleteMemoryKey(key);
    }
  };

  return [memoryRead, memoryWrite, memoryDelete];
}
