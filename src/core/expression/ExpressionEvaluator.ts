/**
 * 安全数学与条件表达式求值器（不依赖 eval / new Function）
 *
 * 支持语法：
 * - 数字、字符串("男" / '北京')、布尔值(true / false)
 * - 上游转盘变量：`@转盘名`（如 `@学籍`、`@身高`）或 `@[带括号名称]`
 * - 局部变量：`x`（当前数字选项值）、`i`（索引 0..n-1）、`n`（总选项数）、`pi`、`e`
 * - 运算符：`+ - * / % ^`、`== != < <= > >=`、`&& || !`、三元 `条件 ? 真 : 假`
 * - 可扩展内置函数：`exp`, `abs`, `sqrt`, `pow`, `min`, `max`, `clamp`, `in`, `contains` 等
 */

export type EvalValue = number | string | boolean;
export type CustomFunc = (...args: EvalValue[]) => EvalValue;

export interface EvalScope {
  /** 上游转盘结果映射（通过 @变量名 访问） */
  variables: Record<string, string | number>;
  /** 局部作用域（如 x, i, n） */
  locals?: Record<string, EvalValue>;
}

type TokenType =
  | 'number'
  | 'string'
  | 'ident'
  | 'var'
  | 'op'
  | 'paren'
  | 'comma'
  | 'question'
  | 'colon'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
}

const MAX_EXPR_LENGTH = 500;

export class ExpressionEvaluator {
  private functions = new Map<string, CustomFunc>();

  constructor() {
    this.registerDefaults();
  }

  /** 注册自定义函数接口：后续想加新数学/业务函数只需调用此方法 */
  registerFunction(name: string, fn: CustomFunc): void {
    this.functions.set(name.toLowerCase(), fn);
  }

  /** 提取表达式中引用的所有 @变量名 */
  extractReferencedVars(expr: string | undefined): string[] {
    if (!expr) return [];
    const vars = new Set<string>();
    const regex = /@(?:\[([^\]]+)\]|([\p{L}\p{N}_]+))/gu;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(expr)) !== null) {
      const name = (match[1] ?? match[2] ?? '').trim();
      if (name) vars.add(name);
    }
    return Array.from(vars);
  }

  /** 求值并返回原始结果 */
  evaluate(expr: string, scope: EvalScope): EvalValue {
    const trimmed = expr.trim();
    if (!trimmed) return 0;
    if (trimmed.length > MAX_EXPR_LENGTH) {
      throw new Error('表达式过长');
    }
    const tokens = this.tokenize(trimmed);
    const parser = new RecursiveParser(tokens, scope, this.functions);
    return parser.parseExpression();
  }

  /** 求值并转为有限数字，异常或 NaN 时回退到 fallback */
  evaluateNumber(expr: string, scope: EvalScope, fallback = 0): number {
    try {
      const val = this.evaluate(expr, scope);
      const num = toNumber(val);
      return Number.isFinite(num) ? num : fallback;
    } catch {
      return fallback;
    }
  }

  /** 求值并转为布尔值 */
  evaluateBoolean(expr: string, scope: EvalScope, fallback = false): boolean {
    try {
      return toBoolean(this.evaluate(expr, scope));
    } catch {
      return fallback;
    }
  }

  private registerDefaults(): void {
    this.registerFunction('abs', (a) => Math.abs(toNumber(a)));
    this.registerFunction('sqrt', (a) => Math.sqrt(Math.max(0, toNumber(a))));
    this.registerFunction('pow', (a, b) => Math.pow(toNumber(a), toNumber(b)));
    this.registerFunction('exp', (a) => Math.exp(toNumber(a)));
    this.registerFunction('ln', (a) => Math.log(Math.max(1e-9, toNumber(a))));
    this.registerFunction('log', (a) => Math.log10(Math.max(1e-9, toNumber(a))));
    this.registerFunction('sin', (a) => Math.sin(toNumber(a)));
    this.registerFunction('cos', (a) => Math.cos(toNumber(a)));
    this.registerFunction('round', (a) => Math.round(toNumber(a)));
    this.registerFunction('floor', (a) => Math.floor(toNumber(a)));
    this.registerFunction('ceil', (a) => Math.ceil(toNumber(a)));
    this.registerFunction('min', (...args) =>
      args.length === 0 ? 0 : Math.min(...args.map(toNumber))
    );
    this.registerFunction('max', (...args) =>
      args.length === 0 ? 0 : Math.max(...args.map(toNumber))
    );
    this.registerFunction('clamp', (val, lo, hi) =>
      Math.min(toNumber(hi), Math.max(toNumber(lo), toNumber(val)))
    );
    this.registerFunction('if', (cond, whenTrue, whenFalse) =>
      toBoolean(cond) ? whenTrue ?? 1 : whenFalse ?? 0
    );
    // in(@学籍, "北京", "上海", "天津", "重庆")
    this.registerFunction('in', (target, ...candidates) => {
      const targetStr = String(target ?? '');
      return candidates.some((c) => String(c ?? '') === targetStr);
    });
    // contains(@成长所在地, "直辖市")
    this.registerFunction('contains', (text, keyword) =>
      String(text ?? '').includes(String(keyword ?? ''))
    );
  }

  private tokenize(input: string): Token[] {
    const tokens: Token[] = [];
    let i = 0;

    while (i < input.length) {
      const ch = input[i];

      // 跳过空白
      if (/\s/.test(ch)) {
        i++;
        continue;
      }

      // 数字字面量
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(input[i + 1] ?? ''))) {
        let start = i;
        while (i < input.length && /[0-9.]/.test(input[i])) i++;
        tokens.push({ type: 'number', value: input.slice(start, i) });
        continue;
      }

      // 字符串字面量
      if (ch === '"' || ch === "'") {
        const quote = ch;
        i++;
        let str = '';
        while (i < input.length && input[i] !== quote) {
          if (input[i] === '\\' && i + 1 < input.length) {
            i++;
          }
          str += input[i++];
        }
        i++; // 跳过闭合引号
        tokens.push({ type: 'string', value: str });
        continue;
      }

      // 上游变量：@变量名 或 @[任意名称]
      if (ch === '@') {
        i++;
        if (input[i] === '[') {
          i++;
          let name = '';
          while (i < input.length && input[i] !== ']') name += input[i++];
          i++; // 跳过 ]
          tokens.push({ type: 'var', value: name.trim() });
        } else {
          let name = '';
          while (i < input.length && /[\p{L}\p{N}_]/u.test(input[i])) {
            name += input[i++];
          }
          tokens.push({ type: 'var', value: name });
        }
        continue;
      }

      // 双字符运算符
      const two = input.slice(i, i + 2);
      if (['==', '!=', '<=', '>=', '&&', '||'].includes(two)) {
        tokens.push({ type: 'op', value: two });
        i += 2;
        continue;
      }

      // 单字符符号
      if ('+-*/%^<>!'.includes(ch)) {
        tokens.push({ type: 'op', value: ch });
        i++;
        continue;
      }
      if (ch === '(' || ch === ')') {
        tokens.push({ type: 'paren', value: ch });
        i++;
        continue;
      }
      if (ch === ',') {
        tokens.push({ type: 'comma', value: ch });
        i++;
        continue;
      }
      if (ch === '?') {
        tokens.push({ type: 'question', value: ch });
        i++;
        continue;
      }
      if (ch === ':') {
        tokens.push({ type: 'colon', value: ch });
        i++;
        continue;
      }

      // 标识符（函数名、x、i、n、true、false）
      if (/[\p{L}_]/u.test(ch)) {
        let name = '';
        while (i < input.length && /[\p{L}\p{N}_]/u.test(input[i])) {
          name += input[i++];
        }
        tokens.push({ type: 'ident', value: name });
        continue;
      }

      throw new Error(`无法识别的字符: ${ch}`);
    }

    tokens.push({ type: 'eof', value: '' });
    return tokens;
  }
}

/** 内部递归下降解析器 */
class RecursiveParser {
  private pos = 0;

  constructor(
    private tokens: Token[],
    private scope: EvalScope,
    private functions: Map<string, CustomFunc>
  ) {}

  private peek(): Token {
    return this.tokens[this.pos] ?? { type: 'eof', value: '' };
  }

  private consume(): Token {
    return this.tokens[this.pos++] ?? { type: 'eof', value: '' };
  }

  parseExpression(): EvalValue {
    return this.parseTernary();
  }

  private parseTernary(): EvalValue {
    const cond = this.parseOr();
    if (this.peek().type === 'question') {
      this.consume();
      const whenTrue = this.parseTernary();
      if (this.peek().type === 'colon') {
        this.consume();
        const whenFalse = this.parseTernary();
        return toBoolean(cond) ? whenTrue : whenFalse;
      }
    }
    return cond;
  }

  private parseOr(): EvalValue {
    let left = this.parseAnd();
    while (this.peek().type === 'op' && this.peek().value === '||') {
      this.consume();
      const right = this.parseAnd();
      left = toBoolean(left) || toBoolean(right);
    }
    return left;
  }

  private parseAnd(): EvalValue {
    let left = this.parseEquality();
    while (this.peek().type === 'op' && this.peek().value === '&&') {
      this.consume();
      const right = this.parseEquality();
      left = toBoolean(left) && toBoolean(right);
    }
    return left;
  }

  private parseEquality(): EvalValue {
    let left = this.parseComparison();
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '==' || this.peek().value === '!=')
    ) {
      const op = this.consume().value;
      const right = this.parseComparison();
      const isEqual =
        typeof left === 'number' && typeof right === 'number'
          ? left === right
          : String(left) === String(right);
      left = op === '==' ? isEqual : !isEqual;
    }
    return left;
  }

  private parseComparison(): EvalValue {
    let left = this.parseAdditive();
    while (
      this.peek().type === 'op' &&
      ['<', '<=', '>', '>='].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      const right = this.parseAdditive();
      const a = toNumber(left);
      const b = toNumber(right);
      if (op === '<') left = a < b;
      else if (op === '<=') left = a <= b;
      else if (op === '>') left = a > b;
      else left = a >= b;
    }
    return left;
  }

  private parseAdditive(): EvalValue {
    let left = this.parseMultiplicative();
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      const op = this.consume().value;
      const right = this.parseMultiplicative();
      left = op === '+' ? toNumber(left) + toNumber(right) : toNumber(left) - toNumber(right);
    }
    return left;
  }

  private parseMultiplicative(): EvalValue {
    let left = this.parsePower();
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%')
    ) {
      const op = this.consume().value;
      const right = this.parsePower();
      const a = toNumber(left);
      const b = toNumber(right);
      if (op === '*') left = a * b;
      else if (op === '/') left = b === 0 ? 0 : a / b;
      else left = b === 0 ? 0 : a % b;
    }
    return left;
  }

  private parsePower(): EvalValue {
    const base = this.parseUnary();
    if (this.peek().type === 'op' && this.peek().value === '^') {
      this.consume();
      const exponent = this.parsePower(); // 右结合
      return Math.pow(toNumber(base), toNumber(exponent));
    }
    return base;
  }

  private parseUnary(): EvalValue {
    if (this.peek().type === 'op' && ['-', '+', '!'].includes(this.peek().value)) {
      const op = this.consume().value;
      const val = this.parseUnary();
      if (op === '-') return -toNumber(val);
      if (op === '+') return toNumber(val);
      return !toBoolean(val);
    }
    return this.parsePrimary();
  }

  private parsePrimary(): EvalValue {
    const token = this.peek();

    if (token.type === 'number') {
      this.consume();
      return Number(token.value);
    }

    if (token.type === 'string') {
      this.consume();
      return token.value;
    }

    if (token.type === 'var') {
      this.consume();
      const val = this.scope.variables[token.value];
      return val !== undefined ? val : '';
    }

    if (token.type === 'paren' && token.value === '(') {
      this.consume();
      const inner = this.parseExpression();
      if (this.peek().type === 'paren' && this.peek().value === ')') {
        this.consume();
      }
      return inner;
    }

    if (token.type === 'ident') {
      this.consume();
      const name = token.value;

      // 函数调用
      if (this.peek().type === 'paren' && this.peek().value === '(') {
        this.consume();
        const args: EvalValue[] = [];
        while (
          this.peek().type !== 'eof' &&
          !(this.peek().type === 'paren' && this.peek().value === ')')
        ) {
          args.push(this.parseExpression());
          if (this.peek().type === 'comma') {
            this.consume();
          } else {
            break;
          }
        }
        if (this.peek().type === 'paren' && this.peek().value === ')') {
          this.consume();
        }
        const fn = this.functions.get(name.toLowerCase());
        if (!fn) throw new Error(`未知函数: ${name}`);
        return fn(...args);
      }

      // 布尔字面量与常量
      if (name === 'true') return true;
      if (name === 'false') return false;
      if (name.toLowerCase() === 'pi') return Math.PI;
      if (name.toLowerCase() === 'e') return Math.E;

      // 局部变量（x, i, n）
      if (this.scope.locals && name in this.scope.locals) {
        return this.scope.locals[name];
      }

      return 0;
    }

    return 0;
  }
}

export function toNumber(val: EvalValue | undefined): number {
  if (typeof val === 'number') return val;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'string') {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function toBoolean(val: EvalValue | undefined): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0 && !Number.isNaN(val);
  if (typeof val === 'string') return val.length > 0 && val !== 'false' && val !== '0';
  return false;
}

export const defaultEvaluator = new ExpressionEvaluator();
