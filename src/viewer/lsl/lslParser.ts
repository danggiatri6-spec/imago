import type {
  LslBlockStmt,
  LslEventHandler,
  LslExpr,
  LslFunctionDecl,
  LslParam,
  LslProgramAst,
  LslStateDecl,
  LslStmt,
  LslTypeName,
  LslVarDecl,
} from "./lslTypes";

const LSL_TYPES = new Set<LslTypeName>([
  "integer",
  "float",
  "string",
  "key",
  "vector",
  "rotation",
  "list",
  "void",
]);

type TokenKind =
  | "ident"
  | "int"
  | "float"
  | "string"
  | "punct"
  | "eof";

interface Token {
  kind: TokenKind;
  value: string;
  line: number;
  col: number;
}

const MULTI_CHAR_OPS = [
  "++",
  "--",
  "==",
  "!=",
  "<=",
  ">=",
  "&&",
  "||",
  "<<",
  ">>",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
];

export function tokenizeLsl(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const advance = (n = 1) => {
    for (let k = 0; k < n; k++) {
      if (source[i] === "\n") {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };

  while (i < source.length) {
    const ch = source[i];
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      advance();
      continue;
    }

    // Line comment
    if (ch === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") advance();
      continue;
    }

    // Block comment
    if (ch === "/" && source[i + 1] === "*") {
      advance(2);
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
        advance();
      }
      if (i < source.length) advance(2);
      continue;
    }

    const startLine = line;
    const startCol = col;

    // String literal
    if (ch === '"') {
      advance();
      let str = "";
      while (i < source.length && source[i] !== '"') {
        if (source[i] === "\\") {
          advance();
          if (i >= source.length) break;
          const esc = source[i];
          if (esc === "n") str += "\n";
          else if (esc === "t") str += "\t";
          else if (esc === "r") str += "\r";
          else str += esc;
          advance();
        } else {
          str += source[i];
          advance();
        }
      }
      if (source[i] !== '"') {
        throw new SyntaxError(`Unterminated string literal at line ${startLine}:${startCol}`);
      }
      advance();
      tokens.push({ kind: "string", value: str, line: startLine, col: startCol });
      continue;
    }

    // Number literal (hex, float, int)
    if ((ch >= "0" && ch <= "9") || (ch === "." && source[i + 1] >= "0" && source[i + 1] <= "9")) {
      const start = i;
      if (ch === "0" && (source[i + 1] === "x" || source[i + 1] === "X")) {
        advance(2);
        while (i < source.length && /[0-9a-fA-F]/.test(source[i])) advance();
        tokens.push({ kind: "int", value: source.slice(start, i), line: startLine, col: startCol });
        continue;
      }
      let isFloat = ch === ".";
      while (i < source.length && source[i] >= "0" && source[i] <= "9") advance();
      if (source[i] === ".") {
        isFloat = true;
        advance();
        while (i < source.length && source[i] >= "0" && source[i] <= "9") advance();
      }
      if (source[i] === "e" || source[i] === "E") {
        isFloat = true;
        advance();
        if (source[i] === "+" || source[i] === "-") advance();
        while (i < source.length && source[i] >= "0" && source[i] <= "9") advance();
      }
      tokens.push({
        kind: isFloat ? "float" : "int",
        value: source.slice(start, i),
        line: startLine,
        col: startCol,
      });
      continue;
    }

    // Identifier / keyword
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < source.length && /[a-zA-Z0-9_]/.test(source[i])) advance();
      tokens.push({ kind: "ident", value: source.slice(start, i), line: startLine, col: startCol });
      continue;
    }

    // Multi-char operators
    const two = source.slice(i, i + 2);
    if (MULTI_CHAR_OPS.includes(two)) {
      advance(2);
      tokens.push({ kind: "punct", value: two, line: startLine, col: startCol });
      continue;
    }

    // Single-char punctuation
    advance();
    tokens.push({ kind: "punct", value: ch, line: startLine, col: startCol });
  }

  tokens.push({ kind: "eof", value: "", line, col });
  return tokens;
}

class LslParser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1];
  }

  private next(): Token {
    const t = this.peek();
    if (t.kind !== "eof") this.pos++;
    return t;
  }

  private match(kind: TokenKind, value?: string): boolean {
    const t = this.peek();
    if (t.kind !== kind) return false;
    if (value !== undefined && t.value !== value) return false;
    this.pos++;
    return true;
  }

  private expect(kind: TokenKind, value?: string): Token {
    const t = this.peek();
    if (t.kind !== kind || (value !== undefined && t.value !== value)) {
      throw new SyntaxError(
        `Expected ${value ?? kind}, got "${t.value || t.kind}" at line ${t.line}:${t.col}`,
      );
    }
    this.pos++;
    return t;
  }

  private isTypeToken(t: Token): boolean {
    return t.kind === "ident" && LSL_TYPES.has(t.value as LslTypeName);
  }

  parseProgram(): LslProgramAst {
    const globals: LslVarDecl[] = [];
    const functions: Record<string, LslFunctionDecl> = {};
    const states: Record<string, LslStateDecl> = {};

    while (this.peek().kind !== "eof") {
      const t = this.peek();
      if (t.kind === "ident" && t.value === "default") {
        this.next();
        const stateDecl = this.parseStateBody("default");
        states["default"] = stateDecl;
        continue;
      }
      if (t.kind === "ident" && t.value === "state") {
        this.next();
        const name = this.expect("ident").value;
        const stateDecl = this.parseStateBody(name);
        states[name] = stateDecl;
        continue;
      }

      if (this.isTypeToken(t)) {
        const typeName = this.next().value as LslTypeName;
        const name = this.expect("ident").value;
        if (this.peek().value === "(") {
          const fn = this.parseFunctionRest(typeName, name);
          functions[fn.name] = fn;
        } else {
          const v = this.parseVarRest(typeName, name);
          globals.push(v);
        }
        continue;
      }

      // Function without explicit return type (void in LSL)
      if (t.kind === "ident" && this.peek(1).value === "(") {
        const name = this.next().value;
        const fn = this.parseFunctionRest("void", name);
        functions[fn.name] = fn;
        continue;
      }

      throw new SyntaxError(
        `Unexpected token "${t.value}" at top level (line ${t.line}:${t.col})`,
      );
    }

    if (!states["default"]) {
      throw new SyntaxError("LSL script must contain a default state");
    }

    return { globals, functions, states };
  }

  private parseVarRest(type: LslTypeName, name: string): LslVarDecl {
    let init: LslExpr | undefined;
    if (this.match("punct", "=")) {
      init = this.parseExpression();
    }
    this.expect("punct", ";");
    return { kind: "var", type, name, init };
  }

  private parseParams(): LslParam[] {
    this.expect("punct", "(");
    const params: LslParam[] = [];
    if (!this.match("punct", ")")) {
      do {
        const type = this.expect("ident").value as LslTypeName;
        const name = this.expect("ident").value;
        params.push({ type, name });
      } while (this.match("punct", ","));
      this.expect("punct", ")");
    }
    return params;
  }

  private parseFunctionRest(returnType: LslTypeName, name: string): LslFunctionDecl {
    const params = this.parseParams();
    const body = this.parseBlock();
    return { kind: "function", returnType, name, params, body };
  }

  private parseStateBody(stateName: string): LslStateDecl {
    this.expect("punct", "{");
    const events: Record<string, LslEventHandler> = {};
    while (!this.match("punct", "}")) {
      if (this.peek().kind === "eof") {
        throw new SyntaxError(`Unterminated state "${stateName}"`);
      }
      const eventName = this.expect("ident").value;
      const params = this.parseParams();
      const body = this.parseBlock();
      events[eventName] = { name: eventName, params, body };
    }
    return { name: stateName, events };
  }

  private parseBlock(): LslBlockStmt {
    this.expect("punct", "{");
    const statements: LslStmt[] = [];
    while (!this.match("punct", "}")) {
      if (this.peek().kind === "eof") {
        throw new SyntaxError("Unterminated block { ... }");
      }
      statements.push(this.parseStatement());
    }
    return { kind: "block", statements };
  }

  private parseStatement(): LslStmt {
    const t = this.peek();

    if (t.value === "{") return this.parseBlock();
    if (this.match("punct", ";")) return { kind: "empty" };

    // @label;
    if (this.match("punct", "@")) {
      const label = this.expect("ident").value;
      this.expect("punct", ";");
      return { kind: "label", label };
    }

    if (t.kind === "ident") {
      if (t.value === "if") {
        this.next();
        this.expect("punct", "(");
        const cond = this.parseExpression();
        this.expect("punct", ")");
        const thenBranch = this.parseStatement();
        const elseBranch = this.match("ident", "else") ? this.parseStatement() : undefined;
        return { kind: "if", cond, thenBranch, elseBranch };
      }

      if (t.value === "while") {
        this.next();
        this.expect("punct", "(");
        const cond = this.parseExpression();
        this.expect("punct", ")");
        const body = this.parseStatement();
        return { kind: "while", cond, body };
      }

      if (t.value === "do") {
        this.next();
        const body = this.parseStatement();
        this.expect("ident", "while");
        this.expect("punct", "(");
        const cond = this.parseExpression();
        this.expect("punct", ")");
        this.expect("punct", ";");
        return { kind: "doWhile", body, cond };
      }

      if (t.value === "for") {
        this.next();
        this.expect("punct", "(");
        let init: LslExpr[] | undefined;
        if (!this.match("punct", ";")) {
          init = this.parseExprList();
          this.expect("punct", ";");
        }
        let cond: LslExpr | undefined;
        if (!this.match("punct", ";")) {
          cond = this.parseExpression();
          this.expect("punct", ";");
        }
        let step: LslExpr[] | undefined;
        if (!this.match("punct", ")")) {
          step = this.parseExprList();
          this.expect("punct", ")");
        }
        const body = this.parseStatement();
        return { kind: "for", init, cond, step, body };
      }

      if (t.value === "return") {
        this.next();
        if (this.match("punct", ";")) return { kind: "return" };
        const value = this.parseExpression();
        this.expect("punct", ";");
        return { kind: "return", value };
      }

      if (t.value === "state") {
        this.next();
        const target = this.expect("ident").value;
        this.expect("punct", ";");
        return { kind: "state", target };
      }

      if (t.value === "jump") {
        this.next();
        const label = this.expect("ident").value;
        this.expect("punct", ";");
        return { kind: "jump", label };
      }

      if (this.isTypeToken(t) && this.peek(1).kind === "ident") {
        const type = this.next().value as LslTypeName;
        const name = this.expect("ident").value;
        return this.parseVarRest(type, name);
      }
    }

    const expr = this.parseExpression();
    this.expect("punct", ";");
    return { kind: "expr", expr };
  }

  private parseExprList(): LslExpr[] {
    const list: LslExpr[] = [this.parseExpression()];
    while (this.match("punct", ",")) {
      list.push(this.parseExpression());
    }
    return list;
  }

  private parseExpression(): LslExpr {
    return this.parseAssignment();
  }

  private parseAssignment(): LslExpr {
    const left = this.parseLogicalOr();
    const t = this.peek();
    if (
      t.kind === "punct" &&
      (t.value === "=" ||
        t.value === "+=" ||
        t.value === "-=" ||
        t.value === "*=" ||
        t.value === "/=" ||
        t.value === "%=")
    ) {
      const op = this.next().value;
      const value = this.parseAssignment();
      return { kind: "assign", op, target: left, value };
    }
    return left;
  }

  private parseLogicalOr(): LslExpr {
    let expr = this.parseLogicalAnd();
    while (this.match("punct", "||")) {
      expr = { kind: "binary", op: "||", left: expr, right: this.parseLogicalAnd() };
    }
    return expr;
  }

  private parseLogicalAnd(): LslExpr {
    let expr = this.parseBitOr();
    while (this.match("punct", "&&")) {
      expr = { kind: "binary", op: "&&", left: expr, right: this.parseBitOr() };
    }
    return expr;
  }

  private parseBitOr(): LslExpr {
    let expr = this.parseBitXor();
    while (this.match("punct", "|")) {
      expr = { kind: "binary", op: "|", left: expr, right: this.parseBitXor() };
    }
    return expr;
  }

  private parseBitXor(): LslExpr {
    let expr = this.parseBitAnd();
    while (this.match("punct", "^")) {
      expr = { kind: "binary", op: "^", left: expr, right: this.parseBitAnd() };
    }
    return expr;
  }

  private parseBitAnd(): LslExpr {
    let expr = this.parseEquality();
    while (this.match("punct", "&")) {
      expr = { kind: "binary", op: "&", left: expr, right: this.parseEquality() };
    }
    return expr;
  }

  private parseEquality(): LslExpr {
    let expr = this.parseRelational();
    while (this.peek().value === "==" || this.peek().value === "!=") {
      const op = this.next().value;
      expr = { kind: "binary", op, left: expr, right: this.parseRelational() };
    }
    return expr;
  }

  private parseRelational(): LslExpr {
    let expr = this.parseShift();
    while (
      this.peek().value === "<" ||
      this.peek().value === ">" ||
      this.peek().value === "<=" ||
      this.peek().value === ">="
    ) {
      const op = this.next().value;
      expr = { kind: "binary", op, left: expr, right: this.parseShift() };
    }
    return expr;
  }

  private parseShift(): LslExpr {
    let expr = this.parseAdditive();
    while (this.peek().value === "<<" || this.peek().value === ">>") {
      const op = this.next().value;
      expr = { kind: "binary", op, left: expr, right: this.parseAdditive() };
    }
    return expr;
  }

  private parseAdditive(): LslExpr {
    let expr = this.parseMultiplicative();
    while (this.peek().value === "+" || this.peek().value === "-") {
      const op = this.next().value;
      expr = { kind: "binary", op, left: expr, right: this.parseMultiplicative() };
    }
    return expr;
  }

  private parseMultiplicative(): LslExpr {
    let expr = this.parseUnary();
    while (this.peek().value === "*" || this.peek().value === "/" || this.peek().value === "%") {
      const op = this.next().value;
      expr = { kind: "binary", op, left: expr, right: this.parseUnary() };
    }
    return expr;
  }

  private parseUnary(): LslExpr {
    const t = this.peek();
    // Type cast: (integer)expr, (float)expr, etc.
    if (
      t.value === "(" &&
      this.isTypeToken(this.peek(1)) &&
      this.peek(2).value === ")"
    ) {
      this.next();
      const targetType = this.next().value as LslTypeName;
      this.next();
      return { kind: "cast", targetType, expr: this.parseUnary() };
    }

    if (
      t.kind === "punct" &&
      (t.value === "!" || t.value === "-" || t.value === "+" || t.value === "~" || t.value === "++" || t.value === "--")
    ) {
      const op = this.next().value as "!" | "-" | "+" | "~" | "++" | "--";
      return { kind: "unary", op, expr: this.parseUnary(), postfix: false };
    }

    return this.parsePostfix();
  }

  private parsePostfix(): LslExpr {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match("punct", ".")) {
        const field = this.expect("ident").value;
        if (field !== "x" && field !== "y" && field !== "z" && field !== "s") {
          throw new SyntaxError(`Invalid vector/rotation component ".${field}"`);
        }
        expr = { kind: "member", target: expr, field };
        continue;
      }
      if (this.peek().value === "++" || this.peek().value === "--") {
        const op = this.next().value as "++" | "--";
        expr = { kind: "unary", op, expr, postfix: true };
        continue;
      }
      break;
    }
    return expr;
  }

  private parsePrimary(): LslExpr {
    const t = this.peek();

    if (t.kind === "int") {
      this.next();
      return { kind: "literal", type: "integer", value: parseInt(t.value, t.value.startsWith("0x") || t.value.startsWith("0X") ? 16 : 10) | 0 };
    }
    if (t.kind === "float") {
      this.next();
      return { kind: "literal", type: "float", value: parseFloat(t.value) };
    }
    if (t.kind === "string") {
      this.next();
      return { kind: "literal", type: "string", value: t.value };
    }

    if (this.match("punct", "(")) {
      const inner = this.parseExpression();
      this.expect("punct", ")");
      return inner;
    }

    // List literal [a, b, c]
    if (this.match("punct", "[")) {
      const items: LslExpr[] = [];
      if (!this.match("punct", "]")) {
        do {
          items.push(this.parseExpression());
        } while (this.match("punct", ","));
        this.expect("punct", "]");
      }
      return { kind: "list", items };
    }

    // Vector <x, y, z> or Rotation <x, y, z, s>
    if (this.match("punct", "<")) {
      const x = this.parseAdditive();
      this.expect("punct", ",");
      const y = this.parseAdditive();
      this.expect("punct", ",");
      const z = this.parseAdditive();
      if (this.match("punct", ",")) {
        const s = this.parseAdditive();
        this.expect("punct", ">");
        return { kind: "rotation", x, y, z, s };
      }
      this.expect("punct", ">");
      return { kind: "vector", x, y, z };
    }

    if (t.kind === "ident") {
      this.next();
      if (this.match("punct", "(")) {
        const args: LslExpr[] = [];
        if (!this.match("punct", ")")) {
          do {
            args.push(this.parseExpression());
          } while (this.match("punct", ","));
          this.expect("punct", ")");
        }
        return { kind: "call", name: t.value, args };
      }
      return { kind: "ident", name: t.value };
    }

    throw new SyntaxError(`Unexpected token "${t.value || t.kind}" at line ${t.line}:${t.col}`);
  }
}

export function parseLsl(source: string): LslProgramAst {
  const tokens = tokenizeLsl(source);
  return new LslParser(tokens).parseProgram();
}
