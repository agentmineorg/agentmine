import * as acorn from 'acorn';

const BLOCKED_PROPS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_STEPS = 50_000;

interface Env {
  parent: Env | null;
  vars: Map<string, unknown>;
}

class ReturnSignal {
  constructor(public value: unknown) {}
}
class BreakSignal {}
class ContinueSignal {}

function createEnv(parent: Env | null = null): Env {
  return { parent, vars: new Map() };
}

function getVar(env: Env, name: string): unknown {
  let cur: Env | null = env;
  while (cur) {
    if (cur.vars.has(name)) return cur.vars.get(name);
    cur = cur.parent;
  }
  return undefined;
}

function setVar(env: Env, name: string, value: unknown): void {
  let cur: Env | null = env;
  while (cur) {
    if (cur.vars.has(name)) {
      cur.vars.set(name, value);
      return;
    }
    cur = cur.parent;
  }
  env.vars.set(name, value);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AstNode = any;

export function runSafeJsFunction(
  code: string,
  fnName: string,
  testCases: Array<{ name: string; args: unknown[]; expected: unknown }>,
): { ok: boolean; passedTests: number; totalTests: number; failures: string[]; error?: string } {
  let ast: AstNode;
  try {
    ast = acorn.parse(code, { ecmaVersion: 2022, sourceType: 'script' });
  } catch (err) {
    return {
      ok: false,
      passedTests: 0,
      totalTests: testCases.length,
      failures: [],
      error: `Syntax error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  let steps = 0;
  const tick = () => {
    steps++;
    if (steps > MAX_STEPS) {
      throw new Error(`Execution step limit exceeded (${MAX_STEPS} ops). Check for infinite loops.`);
    }
  };

  const globalEnv = createEnv(null);
  globalEnv.vars.set('Math', Math);
  globalEnv.vars.set('Number', Number);
  globalEnv.vars.set('String', String);
  globalEnv.vars.set('Boolean', Boolean);
  globalEnv.vars.set('Array', Array);
  globalEnv.vars.set('Object', {
    keys: Object.keys,
    values: Object.values,
    entries: Object.entries,
    assign: Object.assign,
    fromEntries: Object.fromEntries,
  });
  globalEnv.vars.set('JSON', JSON);
  globalEnv.vars.set('parseInt', parseInt);
  globalEnv.vars.set('parseFloat', parseFloat);
  globalEnv.vars.set('isNaN', isNaN);
  globalEnv.vars.set('Infinity', Infinity);
  globalEnv.vars.set('NaN', NaN);
  globalEnv.vars.set('undefined', undefined);

  function makeCallable(node: AstNode, closureEnv: Env) {
    return (...callArgs: unknown[]) => {
      const fnEnv = createEnv(closureEnv);
      (node.params || []).forEach((param: AstNode, idx: number) => {
        const val = idx < callArgs.length ? callArgs[idx] : undefined;
        if (param.type === 'Identifier') {
          fnEnv.vars.set(param.name, val);
        } else if (param.type === 'AssignmentPattern' && param.left.type === 'Identifier') {
          fnEnv.vars.set(param.left.name, val === undefined ? evalNode(param.right, fnEnv) : val);
        } else if (param.type === 'RestElement' && param.argument.type === 'Identifier') {
          fnEnv.vars.set(param.argument.name, callArgs.slice(idx));
        }
      });

      if (node.body.type !== 'BlockStatement') {
        return evalNode(node.body, fnEnv);
      }
      try {
        evalNode(node.body, fnEnv);
      } catch (sig) {
        if (sig instanceof ReturnSignal) return sig.value;
        throw sig;
      }
      return undefined;
    };
  }

  function getMember(obj: unknown, prop: unknown): unknown {
    if (obj === null || obj === undefined) {
      throw new Error(`Cannot read property '${String(prop)}' of ${String(obj)}`);
    }
    const key = String(prop);
    if (BLOCKED_PROPS.has(key)) throw new Error(`Access to '${key}' is blocked in sandbox.`);
    return (obj as Record<string, unknown>)[key];
  }

  function setMember(obj: unknown, prop: unknown, val: unknown): void {
    if (obj === null || obj === undefined) {
      throw new Error(`Cannot set property '${String(prop)}' of ${String(obj)}`);
    }
    const key = String(prop);
    if (BLOCKED_PROPS.has(key)) throw new Error(`Mutation of '${key}' is blocked in sandbox.`);
    (obj as Record<string, unknown>)[key] = val;
  }

  function evalNode(node: AstNode, env: Env): unknown {
    if (!node) return undefined;
    tick();

    switch (node.type) {
      case 'Program': {
        // Hoist FunctionDeclarations first
        for (const stmt of node.body) {
          if (stmt.type === 'FunctionDeclaration' && stmt.id) {
            env.vars.set(stmt.id.name, makeCallable(stmt, env));
          }
        }
        let last: unknown;
        for (const stmt of node.body) {
          if (stmt.type === 'FunctionDeclaration') continue;
          last = evalNode(stmt, env);
        }
        return last;
      }
      case 'BlockStatement': {
        const blockEnv = createEnv(env);
        for (const stmt of node.body) {
          if (stmt.type === 'FunctionDeclaration' && stmt.id) {
            blockEnv.vars.set(stmt.id.name, makeCallable(stmt, blockEnv));
          }
        }
        for (const stmt of node.body) {
          if (stmt.type === 'FunctionDeclaration') continue;
          evalNode(stmt, blockEnv);
        }
        return undefined;
      }
      case 'EmptyStatement':
        return undefined;
      case 'ExpressionStatement':
        return evalNode(node.expression, env);
      case 'Literal':
        return node.value;
      case 'Identifier':
        return getVar(env, node.name);
      case 'VariableDeclaration': {
        for (const decl of node.declarations) {
          const val = decl.init ? evalNode(decl.init, env) : undefined;
          if (decl.id.type === 'Identifier') {
            env.vars.set(decl.id.name, val);
          } else if (decl.id.type === 'ObjectPattern' && val && typeof val === 'object') {
            for (const p of decl.id.properties) {
              const k = p.key.type === 'Identifier' ? p.key.name : evalNode(p.key, env);
              const target = p.value.type === 'Identifier' ? p.value.name : p.value.left?.name;
              if (target) {
                const raw = getMember(val, k);
                env.vars.set(
                  target,
                  raw === undefined && p.value.type === 'AssignmentPattern'
                    ? evalNode(p.value.right, env)
                    : raw,
                );
              }
            }
          } else if (decl.id.type === 'ArrayPattern' && Array.isArray(val)) {
            decl.id.elements.forEach((el: AstNode, idx: number) => {
              if (el?.type === 'Identifier') env.vars.set(el.name, val[idx]);
            });
          }
        }
        return undefined;
      }
      case 'FunctionDeclaration':
        if (node.id) env.vars.set(node.id.name, makeCallable(node, env));
        return undefined;
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        return makeCallable(node, env);
      case 'ReturnStatement':
        throw new ReturnSignal(node.argument ? evalNode(node.argument, env) : undefined);
      case 'BreakStatement':
        throw new BreakSignal();
      case 'ContinueStatement':
        throw new ContinueSignal();
      case 'IfStatement':
        if (evalNode(node.test, env)) return evalNode(node.consequent, env);
        if (node.alternate) return evalNode(node.alternate, env);
        return undefined;
      case 'ConditionalExpression':
        return evalNode(node.test, env) ? evalNode(node.consequent, env) : evalNode(node.alternate, env);
      case 'WhileStatement': {
        while (evalNode(node.test, env)) {
          tick();
          try {
            evalNode(node.body, env);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return undefined;
      }
      case 'ForStatement': {
        const loopEnv = createEnv(env);
        if (node.init) evalNode(node.init, loopEnv);
        while (!node.test || evalNode(node.test, loopEnv)) {
          tick();
          try {
            evalNode(node.body, loopEnv);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) {
              if (node.update) evalNode(node.update, loopEnv);
              continue;
            }
            throw sig;
          }
          if (node.update) evalNode(node.update, loopEnv);
        }
        return undefined;
      }
      case 'ForOfStatement': {
        const iterable = evalNode(node.right, env);
        if (!iterable || typeof (iterable as Iterable<unknown>)[Symbol.iterator] !== 'function') {
          throw new Error('Right side of for..of is not iterable');
        }
        for (const item of iterable as Iterable<unknown>) {
          tick();
          const iterEnv = createEnv(env);
          if (node.left.type === 'VariableDeclaration') {
            const id = node.left.declarations[0]?.id;
            if (id?.type === 'Identifier') iterEnv.vars.set(id.name, item);
          } else if (node.left.type === 'Identifier') {
            setVar(iterEnv, node.left.name, item);
          }
          try {
            evalNode(node.body, iterEnv);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return undefined;
      }
      case 'ArrayExpression':
        return node.elements.flatMap((el: AstNode) => {
          if (!el) return [undefined];
          if (el.type === 'SpreadElement') {
            const v = evalNode(el.argument, env);
            return Array.isArray(v) ? v : [];
          }
          return [evalNode(el, env)];
        });
      case 'ObjectExpression': {
        const obj: Record<string, unknown> = {};
        for (const prop of node.properties) {
          if (prop.type === 'SpreadElement') {
            const src = evalNode(prop.argument, env);
            if (src && typeof src === 'object') Object.assign(obj, src);
          } else {
            const key = prop.computed
              ? String(evalNode(prop.key, env))
              : prop.key.type === 'Identifier'
                ? prop.key.name
                : String(prop.key.value);
            if (!BLOCKED_PROPS.has(key)) {
              obj[key] = evalNode(prop.value, env);
            }
          }
        }
        return obj;
      }
      case 'MemberExpression': {
        const obj = evalNode(node.object, env);
        if (node.optional && (obj === null || obj === undefined)) return undefined;
        const prop = node.computed ? evalNode(node.property, env) : node.property.name;
        return getMember(obj, prop);
      }
      case 'ChainExpression':
        return evalNode(node.expression, env);
      case 'CallExpression': {
        const callArgs = node.arguments.flatMap((a: AstNode) =>
          a.type === 'SpreadElement' ? (evalNode(a.argument, env) as unknown[]) : [evalNode(a, env)],
        );
        if (node.callee.type === 'MemberExpression') {
          const obj = evalNode(node.callee.object, env);
          if (node.optional && (obj === null || obj === undefined)) return undefined;
          const prop = node.callee.computed
            ? evalNode(node.callee.property, env)
            : node.callee.property.name;
          const fn = getMember(obj, prop);
          if (typeof fn !== 'function') throw new Error(`'${String(prop)}' is not a function`);
          return fn.apply(obj, callArgs);
        }
        const fn = evalNode(node.callee, env);
        if (typeof fn !== 'function') throw new Error('Callee is not a function');
        return fn(...callArgs);
      }
      case 'UnaryExpression': {
        if (node.operator === 'typeof') {
          return typeof evalNode(node.argument, env);
        }
        const v = evalNode(node.argument, env);
        switch (node.operator) {
          case '-': return -(v as number);
          case '+': return +(v as number);
          case '!': return !v;
          case '~': return ~(v as number);
          default: throw new Error(`Unsupported unary operator ${node.operator}`);
        }
      }
      case 'UpdateExpression': {
        const delta = node.operator === '++' ? 1 : -1;
        if (node.argument.type === 'Identifier') {
          const prev = Number(getVar(env, node.argument.name));
          const next = prev + delta;
          setVar(env, node.argument.name, next);
          return node.prefix ? next : prev;
        }
        if (node.argument.type === 'MemberExpression') {
          const obj = evalNode(node.argument.object, env);
          const prop = node.argument.computed
            ? evalNode(node.argument.property, env)
            : node.argument.property.name;
          const prev = Number(getMember(obj, prop));
          const next = prev + delta;
          setMember(obj, prop, next);
          return node.prefix ? next : prev;
        }
        throw new Error('Invalid update expression');
      }
      case 'AssignmentExpression': {
        const right = evalNode(node.right, env);
        const applyOp = (cur: unknown) => {
          switch (node.operator) {
            case '=': return right;
            case '+=': return (cur as number) + (right as number);
            case '-=': return (cur as number) - (right as number);
            case '*=': return (cur as number) * (right as number);
            case '/=': return (cur as number) / (right as number);
            case '%=': return (cur as number) % (right as number);
            default: throw new Error(`Unsupported assignment ${node.operator}`);
          }
        };
        if (node.left.type === 'Identifier') {
          const next = applyOp(getVar(env, node.left.name));
          setVar(env, node.left.name, next);
          return next;
        }
        if (node.left.type === 'MemberExpression') {
          const obj = evalNode(node.left.object, env);
          const prop = node.left.computed ? evalNode(node.left.property, env) : node.left.property.name;
          const next = applyOp(getMember(obj, prop));
          setMember(obj, prop, next);
          return next;
        }
        throw new Error('Invalid assignment target');
      }
      case 'LogicalExpression': {
        const l = evalNode(node.left, env);
        if (node.operator === '&&') return l ? evalNode(node.right, env) : l;
        if (node.operator === '||') return l ? l : evalNode(node.right, env);
        if (node.operator === '??') return l !== null && l !== undefined ? l : evalNode(node.right, env);
        return undefined;
      }
      case 'BinaryExpression': {
        const l = evalNode(node.left, env) as number;
        const r = evalNode(node.right, env) as number;
        switch (node.operator) {
          case '+': return l + r;
          case '-': return l - r;
          case '*': return l * r;
          case '/': return l / r;
          case '%': return l % r;
          case '**': return l ** r;
          case '===': return l === r;
          case '!==': return l !== r;
          case '==': return l == r; // eslint-disable-line eqeqeq
          case '!=': return l != r; // eslint-disable-line eqeqeq
          case '<': return l < r;
          case '<=': return l <= r;
          case '>': return l > r;
          case '>=': return l >= r;
          default: throw new Error(`Unsupported binary operator ${node.operator}`);
        }
      }
      default:
        throw new Error(`Unsupported syntax node: ${node.type}`);
    }
  }

  function deepEqual(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    if (typeof a !== typeof b || a === null || b === null) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
      return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
    }
    if (typeof a === 'object' && typeof b === 'object') {
      const ka = Object.keys(a as Record<string, unknown>);
      const kb = Object.keys(b as Record<string, unknown>);
      return (
        ka.length === kb.length &&
        ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
      );
    }
    return false;
  }

  try {
    evalNode(ast, globalEnv);
    const fn = globalEnv.vars.get(fnName);
    if (typeof fn !== 'function') {
      return {
        ok: false,
        passedTests: 0,
        totalTests: testCases.length,
        failures: [],
        error: `Function \`${fnName}\` not found in submission.`,
      };
    }

    let passedTests = 0;
    const failures: string[] = [];
    for (const tc of testCases) {
      try {
        const actual = fn(...JSON.parse(JSON.stringify(tc.args)));
        if (deepEqual(actual, tc.expected)) passedTests++;
        else failures.push(`${tc.name}: expected ${JSON.stringify(tc.expected)}, got ${JSON.stringify(actual)}`);
      } catch (err) {
        failures.push(`${tc.name}: threw ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return {
      ok: passedTests === testCases.length,
      passedTests,
      totalTests: testCases.length,
      failures,
    };
  } catch (err) {
    return {
      ok: false,
      passedTests: 0,
      totalTests: testCases.length,
      failures: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
