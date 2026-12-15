const SAFE_FUNCTIONS = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  min: Math.min,
  max: Math.max
};

function tokenize(expression) {
  const tokens = [];
  let i = 0;
  while (i < expression.length) {
    const ch = expression[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < expression.length && /[0-9.]/.test(expression[i])) {
        numStr += expression[i];
        i += 1;
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) {
        throw new Error(`Invalid number: "${numStr}"`);
      }
      tokens.push({ type: 'number', value });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expression.length && /[a-zA-Z0-9_]/.test(expression[i])) {
        ident += expression[i];
        i += 1;
      }
      tokens.push({ type: 'ident', value: ident });
      continue;
    }
    if ('+-*/%^(),'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error(`Unsupported character in expression: "${ch}"`);
  }
  return tokens;
}

/**
 * Safe recursive-descent arithmetic evaluator (no eval or Function).
 */
export function evaluateMathExpression(expression) {
  if (typeof expression !== 'string' || !expression.trim()) {
    throw new Error('Expression must be a non-empty string');
  }
  const tokens = tokenize(expression);
  let pos = 0;

  const peek = () => tokens[pos] ?? null;
  const consume = () => tokens[pos++];

  function parseExpression() {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/' || peek().value === '%')) {
      const op = consume().value;
      const right = parsePower();
      if ((op === '/' || op === '%') && right === 0) {
        throw new Error('Division by zero');
      }
      if (op === '*') left *= right;
      else if (op === '/') left /= right;
      else left %= right;
    }
    return left;
  }

  function parsePower() {
    const base = parseUnary();
    if (peek()?.type === 'op' && peek().value === '^') {
      consume();
      const exponent = parsePower();
      return base ** exponent;
    }
    return base;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) {
      throw new Error('Unexpected end of expression');
    }
    if (tok.type === 'number') {
      consume();
      return tok.value;
    }
    if (tok.type === 'ident') {
      const name = consume().value;
      if (name === 'PI') return Math.PI;
      if (name === 'E') return Math.E;
      if (!Object.hasOwn(SAFE_FUNCTIONS, name)) {
        throw new Error(`Unknown function or identifier: "${name}"`);
      }
      if (peek()?.value !== '(') {
        throw new Error(`Expected "(" after function "${name}"`);
      }
      consume();
      const args = [];
      if (peek()?.value !== ')') {
        args.push(parseExpression());
        while (peek()?.value === ',') {
          consume();
          args.push(parseExpression());
        }
      }
      if (peek()?.value !== ')') {
        throw new Error(`Expected ")" after arguments to "${name}"`);
      }
      consume();
      return SAFE_FUNCTIONS[name](...args);
    }
    if (tok.type === 'op' && tok.value === '(') {
      consume();
      const val = parseExpression();
      if (peek()?.value !== ')') {
        throw new Error('Mismatched parentheses');
      }
      consume();
      return val;
    }
    throw new Error(`Unexpected token: "${tok.value}"`);
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing token: "${tokens[pos].value}"`);
  }
  if (!Number.isFinite(result)) {
    throw new Error('Expression did not evaluate to a finite number');
  }
  return result;
}

export function createCalculatorTool() {
  return {
    name: 'calculator',
    description: 'Safely evaluate arithmetic expressions (+, -, *, /, %, ^, parentheses, sqrt, abs, round, floor, ceil, min, max).',
    parameters: {
      type: 'object',
      properties: {
        expression: {
          type: 'string',
          description: 'Arithmetic expression to evaluate, e.g. "(12 + 8) * 2.5"'
        }
      },
      required: ['expression']
    },
    destructive: false,
    async execute({ expression }) {
      const value = evaluateMathExpression(expression);
      return { expression, value };
    }
  };
}
