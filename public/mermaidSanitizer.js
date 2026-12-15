/**
 * Normalizes common LLM-generated Mermaid syntax issues (unquoted colons,
 * parentheses, brackets, and slashes inside node labels) so Mermaid 11 renders reliably.
 */
export function sanitizeMermaidSource(source) {
  if (typeof source !== 'string') return '';

  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('%%') || /^(graph|flowchart|sequenceDiagram|stateDiagram|classDiagram|erDiagram|gantt|pie|gitGraph)\b/.test(trimmed)) {
      return line;
    }

    let fixed = line;
    // Quote stadium/pill nodes: id([label]) -> id(["label"])
    fixed = fixed.replace(/([A-Za-z0-9_-]+)\(\[([^\]"]+)\]\)/g, (_m, id, label) => {
      return `${id}(["${escapeLabel(label)}"])`;
    });
    // Quote circle nodes: id((label)) -> id(("label"))
    fixed = fixed.replace(/([A-Za-z0-9_-]+)\(\(([^)"]+)\)\)/g, (_m, id, label) => {
      return `${id}(("${escapeLabel(label)}"))`;
    });
    // Quote diamond/decision nodes: id{label} -> id{"label"}
    fixed = fixed.replace(/([A-Za-z0-9_-]+)\{([^}"]+)\}/g, (_m, id, label) => {
      return `${id}{"${escapeLabel(label)}"}`;
    });
    // Quote rectangle nodes: id[label] -> id["label"]
    fixed = fixed.replace(/([A-Za-z0-9_-]+)\[([^\]"]+)\]/g, (_m, id, label) => {
      return `${id}["${escapeLabel(label)}"]`;
    });
    return fixed;
  });

  return out.join('\n');
}

function escapeLabel(label) {
  return label
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/"/g, '#quot;')
    .trim();
}
