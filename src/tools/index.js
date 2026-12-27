import { ToolRegistry } from './registry.js';
import { createCalculatorTool } from './calculator.js';
import { createFileReaderTool } from './fileReader.js';
import { createWebSearchTool } from './webSearch.js';
import { createBrowserTool } from './browser.js';
import { createMemoryTools } from './memoryTools.js';
import { createImageGeneratorTool } from './imageGenerator.js';
import { createVideoGeneratorTool } from './videoGenerator.js';
import { createPublicApiTools } from '../connectors/publicApis.js';

export function createDefaultToolRegistry({ config, memoryStore, fetchImpl = fetch }) {
  const registry = new ToolRegistry({ memoryStore });
  registry.register(createCalculatorTool());
  registry.register(createFileReaderTool({ projectRoot: config.projectRoot }));
  registry.register(createWebSearchTool({ searchConfig: config.search, fetchImpl }));
  registry.register(createBrowserTool({ fetchImpl }));
  for (const tool of createMemoryTools(memoryStore)) {
    registry.register(tool);
  }
  for (const tool of createPublicApiTools({ fetchImpl })) {
    registry.register(tool);
  }
  const imageTool = createImageGeneratorTool({ config, fetchImpl });
  registry.register(imageTool);
  registry.register(createVideoGeneratorTool({ config, fetchImpl, imageTool }));
  return registry;
}
