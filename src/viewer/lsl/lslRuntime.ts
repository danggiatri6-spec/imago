import {
  LSL_CONSTANTS,
  NULL_KEY,
  castLslValue,
  cloneLslValue,
  defaultValueForType,
  eulerToRot,
  isRot,
  isVec,
  lslEquals,
  lslToBoolean,
  lslToFloat,
  lslToInteger,
  lslToRot,
  lslToString,
  lslToVector,
  makeRot,
  makeVec,
  normalizeLslIndex,
  rotMultiply,
  rotToEuler,
  vecRotateByRot,
} from "./lslBuiltins";
import { parseLsl } from "./lslParser";
import type {
  LslBlockStmt,
  LslExpr,
  LslHostCallbacks,
  LslListenerRecord,
  LslProgramAst,
  LslStmt,
  LslValue,
} from "./lslTypes";

class ReturnSignal {
  constructor(public readonly value: LslValue | undefined) {}
}

class StateChangeSignal {
  constructor(public readonly targetState: string) {}
}

class JumpSignal {
  constructor(public readonly label: string) {}
}

const MAX_EXEC_STEPS = 100_000;
const MAX_CALL_DEPTH = 64;
// A single top-level event dispatch may not bounce between states forever:
// transitionState() re-enters dispatchEvent, which used to reset the step
// budget and bypass the call-depth guard.
const MAX_STATE_TRANSITIONS_PER_TICK = 8;
const MAX_LISTENERS_PER_SCRIPT = 65;
const MAX_EVENT_QUEUE_PER_SCRIPT = 64;
const MAX_LISTEN_DISPATCH_PER_TICK = 64;

export interface DetectedAgentContext {
  key: string;
  name: string;
  pos: [number, number, number];
  rot: [number, number, number, number];
  touchFace?: number;
}

export class LslScriptInstance {
  public readonly ast: LslProgramAst;
  public currentState = "default";
  public globals: Map<string, LslValue> = new Map();
  public startTimeMs = Date.now();
  public permissionsMask = 0;
  public permissionsKey = NULL_KEY;
  public sitTargetOffset: [number, number, number] | null = null;
  public seatedAvatarKey: string | null = null;
  public activeAnimations: Set<string> = new Set();
  public detectedStack: DetectedAgentContext[] = [];
  private steps = 0;
  private callDepth = 0;
  private dispatchDepth = 0;
  private stateTransitions = 0;

  constructor(
    public readonly scriptId: string,
    public readonly objectId: string,
    public readonly source: string,
    private readonly host: LslHostManager,
  ) {
    this.ast = parseLsl(source);
    this.initGlobals();
  }

  private initGlobals(): void {
    this.globals.clear();
    const rootScope = new Map<string, LslValue>();
    for (const g of this.ast.globals) {
      const val = g.init
        ? this.evalExpr(g.init, [rootScope])
        : defaultValueForType(g.type);
      this.globals.set(g.name, cloneLslValue(val));
    }
  }

  public reset(): void {
    this.host.removeScriptListeners(this.scriptId);
    this.host.setScriptTimer(this.scriptId, 0);
    this.currentState = "default";
    this.startTimeMs = Date.now();
    this.permissionsMask = 0;
    this.permissionsKey = NULL_KEY;
    this.activeAnimations.clear();
    this.initGlobals();
    this.dispatchEvent("state_entry", []);
  }

  public dispatchEvent(
    eventName: string,
    args: LslValue[],
    detected?: DetectedAgentContext[],
  ): void {
    const stateDecl = this.ast.states[this.currentState];
    if (!stateDecl) return;
    const handler = stateDecl.events[eventName];
    if (!handler) return;

    const prevDetected = this.detectedStack;
    if (detected) this.detectedStack = detected;

    // Budgets belong to the whole top-level dispatch: state transitions
    // re-enter this method and must not get a fresh step budget.
    if (this.dispatchDepth === 0) {
      this.steps = 0;
      this.stateTransitions = 0;
    }
    if (this.dispatchDepth >= MAX_CALL_DEPTH) {
      throw new Error(`LSL event dispatch depth limit (${MAX_CALL_DEPTH}) exceeded in ${this.scriptId}`);
    }
    this.dispatchDepth += 1;

    const scope = new Map<string, LslValue>();
    handler.params.forEach((p, idx) => {
      scope.set(
        p.name,
        idx < args.length ? cloneLslValue(args[idx]) : defaultValueForType(p.type),
      );
    });

    try {
      this.execBlock(handler.body, [scope]);
    } catch (err) {
      if (err instanceof StateChangeSignal) {
        this.transitionState(err.targetState);
      } else if (!(err instanceof ReturnSignal)) {
        throw err;
      }
    } finally {
      this.dispatchDepth -= 1;
      this.detectedStack = prevDetected;
    }
  }

  private transitionState(target: string): void {
    if (!this.ast.states[target] || target === this.currentState) return;
    this.stateTransitions += 1;
    if (this.stateTransitions > MAX_STATE_TRANSITIONS_PER_TICK) {
      throw new Error(
        `LSL state transition limit (${MAX_STATE_TRANSITIONS_PER_TICK}) exceeded in ${this.scriptId}`,
      );
    }
    this.dispatchEvent("state_exit", []);
    this.currentState = target;
    this.dispatchEvent("state_entry", []);
  }

  private tickStep(): void {
    this.steps++;
    if (this.steps > MAX_EXEC_STEPS) {
      throw new Error(`LSL execution step limit (${MAX_EXEC_STEPS}) exceeded in ${this.scriptId}`);
    }
  }

  private execBlock(block: LslBlockStmt, scopes: Map<string, LslValue>[]): void {
    const local = new Map<string, LslValue>();
    const nextScopes = [...scopes, local];
    const labelIndex = new Map<string, number>();
    block.statements.forEach((st, idx) => {
      if (st.kind === "label") labelIndex.set(st.label, idx);
    });

    let i = 0;
    while (i < block.statements.length) {
      try {
        this.execStmt(block.statements[i], nextScopes);
        i++;
      } catch (err) {
        if (err instanceof JumpSignal && labelIndex.has(err.label)) {
          i = labelIndex.get(err.label)! + 1;
          continue;
        }
        throw err;
      }
    }
  }

  private execStmt(stmt: LslStmt, scopes: Map<string, LslValue>[]): void {
    this.tickStep();
    switch (stmt.kind) {
      case "empty":
      case "label":
        return;
      case "block":
        this.execBlock(stmt, scopes);
        return;
      case "var": {
        const val = stmt.init
          ? this.evalExpr(stmt.init, scopes)
          : defaultValueForType(stmt.type);
        scopes[scopes.length - 1].set(stmt.name, cloneLslValue(val));
        return;
      }
      case "expr":
        this.evalExpr(stmt.expr, scopes);
        return;
      case "if": {
        const cond = lslToBoolean(this.evalExpr(stmt.cond, scopes));
        if (cond) this.execStmt(stmt.thenBranch, scopes);
        else if (stmt.elseBranch) this.execStmt(stmt.elseBranch, scopes);
        return;
      }
      case "while": {
        while (lslToBoolean(this.evalExpr(stmt.cond, scopes))) {
          this.tickStep();
          this.execStmt(stmt.body, scopes);
        }
        return;
      }
      case "doWhile": {
        do {
          this.tickStep();
          this.execStmt(stmt.body, scopes);
        } while (lslToBoolean(this.evalExpr(stmt.cond, scopes)));
        return;
      }
      case "for": {
        const forScope = new Map<string, LslValue>();
        const inner = [...scopes, forScope];
        if (stmt.init) {
          for (const e of stmt.init) this.evalExpr(e, inner);
        }
        while (!stmt.cond || lslToBoolean(this.evalExpr(stmt.cond, inner))) {
          this.tickStep();
          this.execStmt(stmt.body, inner);
          if (stmt.step) {
            for (const e of stmt.step) this.evalExpr(e, inner);
          }
        }
        return;
      }
      case "return": {
        const v = stmt.value ? this.evalExpr(stmt.value, scopes) : undefined;
        throw new ReturnSignal(v);
      }
      case "state":
        throw new StateChangeSignal(stmt.target);
      case "jump":
        throw new JumpSignal(stmt.label);
    }
  }

  private getVar(name: string, scopes: Map<string, LslValue>[]): LslValue {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) return scopes[i].get(name)!;
    }
    if (this.globals.has(name)) return this.globals.get(name)!;
    if (name in LSL_CONSTANTS) return cloneLslValue(LSL_CONSTANTS[name]);
    return 0;
  }

  private setVar(name: string, value: LslValue, scopes: Map<string, LslValue>[]): void {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) {
        scopes[i].set(name, cloneLslValue(value));
        return;
      }
    }
    this.globals.set(name, cloneLslValue(value));
  }

  private evalExpr(expr: LslExpr, scopes: Map<string, LslValue>[]): LslValue {
    this.tickStep();
    switch (expr.kind) {
      case "literal":
        return expr.value;
      case "vector":
        return makeVec(
          lslToFloat(this.evalExpr(expr.x, scopes)),
          lslToFloat(this.evalExpr(expr.y, scopes)),
          lslToFloat(this.evalExpr(expr.z, scopes)),
        );
      case "rotation":
        return makeRot(
          lslToFloat(this.evalExpr(expr.x, scopes)),
          lslToFloat(this.evalExpr(expr.y, scopes)),
          lslToFloat(this.evalExpr(expr.z, scopes)),
          lslToFloat(this.evalExpr(expr.s, scopes)),
        );
      case "list":
        return expr.items.map((item) => cloneLslValue(this.evalExpr(item, scopes)));
      case "ident":
        return cloneLslValue(this.getVar(expr.name, scopes));
      case "member": {
        const target = this.evalExpr(expr.target, scopes);
        if (isVec(target)) {
          if (expr.field === "x") return target.x;
          if (expr.field === "y") return target.y;
          if (expr.field === "z") return target.z;
          return 0;
        }
        if (isRot(target)) {
          return target[expr.field];
        }
        return 0;
      }
      case "cast":
        return castLslValue(this.evalExpr(expr.expr, scopes), expr.targetType);
      case "unary": {
        if (expr.op === "++" || expr.op === "--") {
          const delta = expr.op === "++" ? 1 : -1;
          if (expr.expr.kind === "ident") {
            const cur = Number(this.getVar(expr.expr.name, scopes)) || 0;
            const next = cur + delta;
            this.setVar(expr.expr.name, next, scopes);
            return expr.postfix ? cur : next;
          }
          return 0;
        }
        const val = this.evalExpr(expr.expr, scopes);
        if (expr.op === "!") return lslToBoolean(val) ? 0 : 1;
        if (expr.op === "~") return ~lslToInteger(val);
        if (expr.op === "+") return val;
        if (expr.op === "-") {
          if (isVec(val)) return makeVec(-val.x, -val.y, -val.z);
          if (isRot(val)) return makeRot(-val.x, -val.y, -val.z, -val.s);
          return -(Number(val) || 0);
        }
        return 0;
      }
      case "assign": {
        const rhs = this.evalExpr(expr.value, scopes);
        if (expr.target.kind === "ident") {
          if (expr.op === "=") {
            this.setVar(expr.target.name, rhs, scopes);
            return cloneLslValue(rhs);
          }
          const cur = this.getVar(expr.target.name, scopes);
          const op = expr.op.slice(0, -1);
          const next = this.applyBinary(op, cur, rhs);
          this.setVar(expr.target.name, next, scopes);
          return cloneLslValue(next);
        }
        if (expr.target.kind === "member" && expr.target.target.kind === "ident") {
          const obj = cloneLslValue(this.getVar(expr.target.target.name, scopes));
          if (isVec(obj) && expr.target.field !== "s") {
            const cur = obj[expr.target.field];
            obj[expr.target.field] =
              expr.op === "="
                ? lslToFloat(rhs)
                : lslToFloat(this.applyBinary(expr.op.slice(0, -1), cur, rhs));
            this.setVar(expr.target.target.name, obj, scopes);
            return obj[expr.target.field];
          }
          if (isRot(obj)) {
            const cur = obj[expr.target.field];
            obj[expr.target.field] =
              expr.op === "="
                ? lslToFloat(rhs)
                : lslToFloat(this.applyBinary(expr.op.slice(0, -1), cur, rhs));
            this.setVar(expr.target.target.name, obj, scopes);
            return obj[expr.target.field];
          }
        }
        return rhs;
      }
      case "binary": {
        if (expr.op === "&&") {
          return lslToBoolean(this.evalExpr(expr.left, scopes)) &&
            lslToBoolean(this.evalExpr(expr.right, scopes))
            ? 1
            : 0;
        }
        if (expr.op === "||") {
          return lslToBoolean(this.evalExpr(expr.left, scopes)) ||
            lslToBoolean(this.evalExpr(expr.right, scopes))
            ? 1
            : 0;
        }
        const left = this.evalExpr(expr.left, scopes);
        const right = this.evalExpr(expr.right, scopes);
        return this.applyBinary(expr.op, left, right);
      }
      case "call": {
        const args = expr.args.map((a) => this.evalExpr(a, scopes));
        if (this.ast.functions[expr.name]) {
          return this.callUserFunction(expr.name, args);
        }
        return this.callBuiltin(expr.name, args);
      }
    }
  }

  private applyBinary(op: string, a: LslValue, b: LslValue): LslValue {
    if (op === "==") return lslEquals(a, b) ? 1 : 0;
    if (op === "!=") return lslEquals(a, b) ? 0 : 1;

    if (op === "+") {
      if (Array.isArray(a) || Array.isArray(b)) {
        const la = Array.isArray(a) ? a.map(cloneLslValue) : [cloneLslValue(a)];
        const lb = Array.isArray(b) ? b.map(cloneLslValue) : [cloneLslValue(b)];
        return [...la, ...lb];
      }
      if (typeof a === "string" || typeof b === "string") {
        return lslToString(a) + lslToString(b);
      }
      if (isVec(a) && isVec(b)) return makeVec(a.x + b.x, a.y + b.y, a.z + b.z);
      if (isRot(a) && isRot(b)) return makeRot(a.x + b.x, a.y + b.y, a.z + b.z, a.s + b.s);
      return (Number(a) || 0) + (Number(b) || 0);
    }

    if (op === "-") {
      if (isVec(a) && isVec(b)) return makeVec(a.x - b.x, a.y - b.y, a.z - b.z);
      if (isRot(a) && isRot(b)) return makeRot(a.x - b.x, a.y - b.y, a.z - b.z, a.s - b.s);
      return (Number(a) || 0) - (Number(b) || 0);
    }

    if (op === "*") {
      if (isVec(a) && isVec(b)) return a.x * b.x + a.y * b.y + a.z * b.z;
      if (isVec(a) && typeof b === "number") return makeVec(a.x * b, a.y * b, a.z * b);
      if (typeof a === "number" && isVec(b)) return makeVec(a * b.x, a * b.y, a * b.z);
      if (isVec(a) && isRot(b)) return vecRotateByRot(a, b);
      if (isRot(a) && isRot(b)) return rotMultiply(a, b);
      return (Number(a) || 0) * (Number(b) || 0);
    }

    if (op === "/") {
      if (isVec(a) && typeof b === "number") return makeVec(a.x / b, a.y / b, a.z / b);
      if (isVec(a) && isRot(b)) {
        const inv = makeRot(-b.x, -b.y, -b.z, b.s);
        return vecRotateByRot(a, inv);
      }
      if (isRot(a) && isRot(b)) {
        const inv = makeRot(-b.x, -b.y, -b.z, b.s);
        return rotMultiply(a, inv);
      }
      const nb = Number(b) || 0;
      if (nb === 0) return 0;
      return (Number(a) || 0) / nb;
    }

    if (op === "%") {
      if (isVec(a) && isVec(b)) {
        return makeVec(
          a.y * b.z - a.z * b.y,
          a.z * b.x - a.x * b.z,
          a.x * b.y - a.y * b.x,
        );
      }
      const nb = lslToInteger(b);
      return nb === 0 ? 0 : lslToInteger(a) % nb;
    }

    const na = Number(a) || 0;
    const nb = Number(b) || 0;
    switch (op) {
      case "<": return na < nb ? 1 : 0;
      case ">": return na > nb ? 1 : 0;
      case "<=": return na <= nb ? 1 : 0;
      case ">=": return na >= nb ? 1 : 0;
      case "&": return lslToInteger(a) & lslToInteger(b);
      case "|": return lslToInteger(a) | lslToInteger(b);
      case "^": return lslToInteger(a) ^ lslToInteger(b);
      case "<<": return lslToInteger(a) << lslToInteger(b);
      case ">>": return lslToInteger(a) >> lslToInteger(b);
      default: return 0;
    }
  }

  private callUserFunction(name: string, args: LslValue[]): LslValue {
    if (this.callDepth >= MAX_CALL_DEPTH) {
      throw new Error(`LSL call depth limit (${MAX_CALL_DEPTH}) exceeded in ${this.scriptId}`);
    }
    const fn = this.ast.functions[name];
    const scope = new Map<string, LslValue>();
    fn.params.forEach((p, idx) => {
      scope.set(
        p.name,
        idx < args.length ? cloneLslValue(args[idx]) : defaultValueForType(p.type),
      );
    });
    this.callDepth += 1;
    try {
      this.execBlock(fn.body, [scope]);
    } catch (err) {
      if (err instanceof ReturnSignal) {
        return err.value !== undefined ? cloneLslValue(err.value) : defaultValueForType(fn.returnType);
      }
      throw err;
    } finally {
      this.callDepth -= 1;
    }
    return defaultValueForType(fn.returnType);
  }

  private callBuiltin(name: string, args: LslValue[]): LslValue {
    const info = this.host.callbacks.getObjectInfo(this.objectId);

    switch (name) {
      // Chat & UI
      case "llSay":
        this.host.say(lslToInteger(args[0]), info.name, info.id, lslToString(args[1]), "say");
        return 0;
      case "llWhisper":
        this.host.say(lslToInteger(args[0]), info.name, info.id, lslToString(args[1]), "whisper");
        return 0;
      case "llShout":
        this.host.say(lslToInteger(args[0]), info.name, info.id, lslToString(args[1]), "shout");
        return 0;
      case "llOwnerSay":
        this.host.say(0, info.name, info.id, lslToString(args[0]), "owner");
        return 0;
      case "llRegionSay":
        this.host.say(lslToInteger(args[0]), info.name, info.id, lslToString(args[1]), "region");
        return 0;
      case "llRegionSayTo":
        this.host.say(lslToInteger(args[1]), info.name, info.id, lslToString(args[2]), "region");
        return 0;
      case "llInstantMessage":
        this.host.say(0, info.name, info.id, lslToString(args[1]), "owner");
        return 0;
      case "llDialog": {
        const avatarId = lslToString(args[0]);
        const msg = lslToString(args[1]);
        const buttons = Array.isArray(args[2]) ? args[2].map(lslToString) : ["OK"];
        const channel = lslToInteger(args[3]);
        this.host.callbacks.onDialog({
          objectId: info.id,
          objectName: info.name,
          ownerName: info.ownerName,
          targetAvatarId: avatarId,
          channel,
          message: msg,
          buttons,
        });
        return 0;
      }
      case "llTextBox": {
        this.host.callbacks.onTextBox?.({
          objectId: info.id,
          objectName: info.name,
          targetAvatarId: lslToString(args[0]),
          message: lslToString(args[1]),
          channel: lslToInteger(args[2]),
        });
        return 0;
      }
      case "llLoadURL":
        this.host.callbacks.onLoadUrl?.(
          lslToString(args[0]),
          lslToString(args[1]),
          lslToString(args[2]),
        );
        return 0;
      case "llSetText":
        this.host.callbacks.updateObject(this.objectId, {
          hoverText: lslToString(args[0]),
        });
        return 0;

      // Listeners
      case "llListen":
        return this.host.addListener(
          this.scriptId,
          lslToInteger(args[0]),
          lslToString(args[1]),
          lslToString(args[2]),
          lslToString(args[3]),
        );
      case "llListenControl":
        this.host.setListenerActive(lslToInteger(args[0]), lslToBoolean(args[1]));
        return 0;
      case "llListenRemove":
        this.host.removeListener(lslToInteger(args[0]));
        return 0;

      // Timers & Time
      case "llSetTimerEvent":
        this.host.setScriptTimer(this.scriptId, lslToFloat(args[0]));
        return 0;
      case "llSleep":
        return 0;
      case "llGetTime":
        return (Date.now() - this.startTimeMs) / 1000;
      case "llResetTime":
        this.startTimeMs = Date.now();
        return 0;
      case "llGetUnixTime":
        return Math.floor(Date.now() / 1000);
      case "llGetTimestamp":
        return new Date().toISOString();
      case "llGetGMTclock": {
        const d = new Date();
        return d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
      }
      case "llGetWallclock": {
        const d = new Date();
        return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
      }

      // Object & Prim
      case "llGetKey":
        return info.id;
      case "llGetOwner":
        return info.ownerId;
      case "llGetOwnerKey":
        return info.ownerId;
      case "llGetObjectName":
        return info.name;
      case "llSetObjectName":
        this.host.callbacks.updateObject(this.objectId, { name: lslToString(args[0]) });
        return 0;
      case "llGetObjectDesc":
        return info.desc;
      case "llSetObjectDesc":
        this.host.callbacks.updateObject(this.objectId, { desc: lslToString(args[0]) });
        return 0;
      case "llGetPos":
      case "llGetLocalPos":
        return makeVec(info.pos[0], info.pos[1], info.pos[2]);
      case "llSetPos":
      case "llSetLocalPos":
      case "llSetRegionPos": {
        const v = lslToVector(args[0]);
        this.host.callbacks.updateObject(this.objectId, { pos: [v.x, v.y, v.z] });
        return 1;
      }
      case "llGetRot":
      case "llGetLocalRot":
        return makeRot(info.rot[0], info.rot[1], info.rot[2], info.rot[3]);
      case "llSetRot":
      case "llSetLocalRot": {
        const r = lslToRot(args[0]);
        this.host.callbacks.updateObject(this.objectId, { rot: [r.x, r.y, r.z, r.s] });
        return 0;
      }
      case "llVolumeDetect":
        return 0;
      case "llGetAgentSize": {
        const id = lslToString(args[0]);
        const av = this.host.callbacks.getAvatarInfo?.(id);
        return av ? makeVec(0.45, 0.6, 1.73) : makeVec(0, 0, 0);
      }
      case "llGetInventoryNumber":
        return 0;
      case "llGetInventoryName":
        return "";
      case "llGiveInventory":
        return 0;
      case "llGetScale":
        return makeVec(info.scale[0], info.scale[1], info.scale[2]);
      case "llSetScale": {
        const s = lslToVector(args[0]);
        this.host.callbacks.updateObject(this.objectId, { scale: [s.x, s.y, s.z] });
        return 0;
      }
      case "llSetColor": {
        const c = lslToVector(args[0]);
        const r = Math.max(0, Math.min(255, Math.round(c.x * 255)));
        const g = Math.max(0, Math.min(255, Math.round(c.y * 255)));
        const b = Math.max(0, Math.min(255, Math.round(c.z * 255)));
        const hex = `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
        this.host.callbacks.updateObject(this.objectId, { color: hex });
        return 0;
      }
      case "llGetColor": {
        const hex = info.color.replace("#", "");
        const n = parseInt(hex, 16);
        if (!Number.isFinite(n)) return makeVec(1, 1, 1);
        return makeVec(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
      }
      case "llSetAlpha":
        this.host.callbacks.updateObject(this.objectId, { alpha: lslToFloat(args[0]) });
        return 0;
      case "llGetAlpha":
        return info.alpha;
      case "llGetLinkNumber":
        return info.linkNumber;
      case "llGetNumberOfPrims":
        return info.primCount;
      case "llMessageLinked":
        this.host.dispatchLinkMessage(
          this.objectId,
          info.linkNumber,
          lslToInteger(args[1]),
          lslToString(args[2]),
          lslToString(args[3]),
        );
        return 0;
      case "llResetScript":
        this.reset();
        return 0;
      case "llSetPrimitiveParams":
      case "llSetLinkPrimitiveParams":
      case "llSetLinkPrimitiveParamsFast": {
        const params = (args.length > 1 ? args[1] : args[0]) as LslValue[];
        if (Array.isArray(params)) {
          this.applyPrimParams(params);
        }
        return 0;
      }

      // Avatar / Permissions / Animation / Sitting
      case "llRequestPermissions": {
        const avatarId = lslToString(args[0]);
        const perm = lslToInteger(args[1]);
        this.permissionsKey = avatarId;
        this.permissionsMask = perm;
        queueMicrotask(() => {
          this.dispatchEvent("run_time_permissions", [perm]);
        });
        return 0;
      }
      case "llGetPermissions":
        return this.permissionsMask;
      case "llGetPermissionsKey":
        return this.permissionsKey;
      case "llStartAnimation": {
        const anim = lslToString(args[0]);
        this.activeAnimations.add(anim);
        this.host.callbacks.onStartAnimation?.(this.permissionsKey, anim);
        return 0;
      }
      case "llStopAnimation": {
        const anim = lslToString(args[0]);
        this.activeAnimations.delete(anim);
        this.host.callbacks.onStopAnimation?.(this.permissionsKey, anim);
        return 0;
      }
      case "llGetAnimationList":
        return [...this.activeAnimations];
      case "llSitTarget": {
        const v = lslToVector(args[0]);
        this.sitTargetOffset = [v.x, v.y, v.z];
        return 0;
      }
      case "llAvatarOnSitTarget":
        return this.seatedAvatarKey ?? NULL_KEY;
      case "llUnSit":
        this.host.callbacks.onUnSit?.(lslToString(args[0]));
        return 0;
      case "llKey2Name":
      case "llGetDisplayName":
      case "llGetUsername": {
        const id = lslToString(args[0]);
        if (id === info.id) return info.name;
        if (id === info.ownerId) return info.ownerName;
        return this.host.callbacks.getAvatarInfo?.(id)?.name ?? "Visitor";
      }
      case "llDetectedKey": {
        const idx = lslToInteger(args[0]);
        return this.detectedStack[idx]?.key ?? NULL_KEY;
      }
      case "llDetectedName": {
        const idx = lslToInteger(args[0]);
        return this.detectedStack[idx]?.name ?? "";
      }
      case "llDetectedPos": {
        const idx = lslToInteger(args[0]);
        const p = this.detectedStack[idx]?.pos;
        return p ? makeVec(p[0], p[1], p[2]) : makeVec(0, 0, 0);
      }
      case "llDetectedRot": {
        const idx = lslToInteger(args[0]);
        const r = this.detectedStack[idx]?.rot;
        return r ? makeRot(r[0], r[1], r[2], r[3]) : makeRot(0, 0, 0, 1);
      }
      case "llDetectedTouchFace": {
        const idx = lslToInteger(args[0]);
        return this.detectedStack[idx]?.touchFace ?? 0;
      }

      // Math & Vectors & Rotations
      case "llSin": return Math.sin(lslToFloat(args[0]));
      case "llCos": return Math.cos(lslToFloat(args[0]));
      case "llTan": return Math.tan(lslToFloat(args[0]));
      case "llAsin": return Math.asin(lslToFloat(args[0]));
      case "llAcos": return Math.acos(lslToFloat(args[0]));
      case "llAtan2": return Math.atan2(lslToFloat(args[0]), lslToFloat(args[1]));
      case "llSqrt": return Math.sqrt(Math.max(0, lslToFloat(args[0])));
      case "llPow": return Math.pow(lslToFloat(args[0]), lslToFloat(args[1]));
      case "llFabs": return Math.abs(lslToFloat(args[0]));
      case "llAbs": return Math.abs(lslToInteger(args[0])) | 0;
      case "llFloor": return Math.floor(lslToFloat(args[0])) | 0;
      case "llCeil": return Math.ceil(lslToFloat(args[0])) | 0;
      case "llRound": return Math.round(lslToFloat(args[0])) | 0;
      case "llFrand": return Math.random() * lslToFloat(args[0]);
      case "llVecMag": {
        const v = lslToVector(args[0]);
        return Math.hypot(v.x, v.y, v.z);
      }
      case "llVecNorm": {
        const v = lslToVector(args[0]);
        const m = Math.hypot(v.x, v.y, v.z);
        return m > 1e-8 ? makeVec(v.x / m, v.y / m, v.z / m) : makeVec(0, 0, 0);
      }
      case "llVecDist": {
        const a = lslToVector(args[0]);
        const b = lslToVector(args[1]);
        return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      }
      case "llEuler2Rot": return eulerToRot(lslToVector(args[0]));
      case "llRot2Euler": return rotToEuler(lslToRot(args[0]));
      case "llAxisAngle2Rot": {
        const axis = lslToVector(args[0]);
        const angle = lslToFloat(args[1]);
        const len = Math.hypot(axis.x, axis.y, axis.z) || 1;
        const s = Math.sin(angle * 0.5);
        return makeRot((axis.x / len) * s, (axis.y / len) * s, (axis.z / len) * s, Math.cos(angle * 0.5));
      }
      case "llRot2Fwd": return vecRotateByRot(makeVec(1, 0, 0), lslToRot(args[0]));
      case "llRot2Left": return vecRotateByRot(makeVec(0, 1, 0), lslToRot(args[0]));
      case "llRot2Up": return vecRotateByRot(makeVec(0, 0, 1), lslToRot(args[0]));
      case "llAngleBetween": {
        const a = lslToRot(args[0]);
        const b = lslToRot(args[1]);
        const dot = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.s * b.s);
        return 2 * Math.acos(Math.min(1, dot));
      }

      // Strings
      case "llStringLength":
        return lslToString(args[0]).length;
      case "llGetSubString": {
        const s = lslToString(args[0]);
        const start = normalizeLslIndex(lslToInteger(args[1]), s.length);
        const end = normalizeLslIndex(lslToInteger(args[2]), s.length);
        if (start <= end) return s.slice(Math.max(0, start), end + 1);
        return s.slice(0, end + 1) + s.slice(start);
      }
      case "llDeleteSubString": {
        const s = lslToString(args[0]);
        const start = normalizeLslIndex(lslToInteger(args[1]), s.length);
        const end = normalizeLslIndex(lslToInteger(args[2]), s.length);
        if (start <= end) return s.slice(0, Math.max(0, start)) + s.slice(end + 1);
        return s.slice(end + 1, start);
      }
      case "llInsertString": {
        const dst = lslToString(args[0]);
        const pos = Math.max(0, Math.min(dst.length, lslToInteger(args[1])));
        const src = lslToString(args[2]);
        return dst.slice(0, pos) + src + dst.slice(pos);
      }
      case "llSubStringIndex":
        return lslToString(args[0]).indexOf(lslToString(args[1]));
      case "llToUpper":
        return lslToString(args[0]).toUpperCase();
      case "llToLower":
        return lslToString(args[0]).toLowerCase();
      case "llStringTrim": {
        const s = lslToString(args[0]);
        const mode = lslToInteger(args[1]);
        if (mode === 1) return s.trimStart();
        if (mode === 2) return s.trimEnd();
        return s.trim();
      }
      case "llParseString2List":
      case "llParseStringKeepNulls": {
        const keepNulls = name === "llParseStringKeepNulls";
        const src = lslToString(args[0]);
        const seps = Array.isArray(args[1]) ? args[1].map(lslToString) : [];
        const spacers = Array.isArray(args[2]) ? args[2].map(lslToString) : [];
        return parseLslStringToList(src, seps, spacers, keepNulls);
      }
      case "llDumpList2String": {
        const list = Array.isArray(args[0]) ? args[0] : [];
        const sep = lslToString(args[1]);
        return list.map(lslToString).join(sep);
      }

      // Lists
      case "llGetListLength":
        return Array.isArray(args[0]) ? args[0].length : 0;
      case "llList2String": {
        const list = Array.isArray(args[0]) ? args[0] : [];
        const idx = normalizeLslIndex(lslToInteger(args[1]), list.length);
        return idx >= 0 && idx < list.length ? lslToString(list[idx]) : "";
      }
      case "llList2Key": {
        const list = Array.isArray(args[0]) ? args[0] : [];
        const idx = normalizeLslIndex(lslToInteger(args[1]), list.length);
        return idx >= 0 && idx < list.length ? lslToString(list[idx]) : NULL_KEY;
      }
      case "llList2Integer": {
        const list = Array.isArray(args[0]) ? args[0] : [];
        const idx = normalizeLslIndex(lslToInteger(args[1]), list.length);
        return idx >= 0 && idx < list.length ? lslToInteger(list[idx]) : 0;
      }
      case "llList2Float": {
        const list = Array.isArray(args[0]) ? args[0] : [];
        const idx = normalizeLslIndex(lslToInteger(args[1]), list.length);
        return idx >= 0 && idx < list.length ? lslToFloat(list[idx]) : 0;
      }
      case "llList2Vector": {
        const list = Array.isArray(args[0]) ? args[0] : [];
        const idx = normalizeLslIndex(lslToInteger(args[1]), list.length);
        return idx >= 0 && idx < list.length ? lslToVector(list[idx]) : makeVec(0, 0, 0);
      }
      case "llList2Rot": {
        const list = Array.isArray(args[0]) ? args[0] : [];
        const idx = normalizeLslIndex(lslToInteger(args[1]), list.length);
        return idx >= 0 && idx < list.length ? lslToRot(list[idx]) : makeRot(0, 0, 0, 1);
      }
      case "llList2List": {
        const list = Array.isArray(args[0]) ? args[0] : [];
        const start = normalizeLslIndex(lslToInteger(args[1]), list.length);
        const end = normalizeLslIndex(lslToInteger(args[2]), list.length);
        if (start <= end) return list.slice(Math.max(0, start), end + 1).map(cloneLslValue);
        return [];
      }
      case "llListInsertList": {
        const dst = Array.isArray(args[0]) ? args[0].map(cloneLslValue) : [];
        const src = Array.isArray(args[1]) ? args[1].map(cloneLslValue) : [];
        const pos = Math.max(0, normalizeLslIndex(lslToInteger(args[2]), dst.length));
        dst.splice(pos, 0, ...src);
        return dst;
      }
      case "llDeleteSubList": {
        const list = Array.isArray(args[0]) ? args[0].map(cloneLslValue) : [];
        const start = normalizeLslIndex(lslToInteger(args[1]), list.length);
        const end = normalizeLslIndex(lslToInteger(args[2]), list.length);
        if (start <= end && start >= 0) {
          list.splice(start, end - start + 1);
        }
        return list;
      }
      case "llListReplaceList": {
        const dst = Array.isArray(args[0]) ? args[0].map(cloneLslValue) : [];
        const src = Array.isArray(args[1]) ? args[1].map(cloneLslValue) : [];
        const start = normalizeLslIndex(lslToInteger(args[2]), dst.length);
        const end = normalizeLslIndex(lslToInteger(args[3]), dst.length);
        if (start <= end && start >= 0) {
          dst.splice(start, end - start + 1, ...src);
        }
        return dst;
      }
      case "llListFindList": {
        const hay = Array.isArray(args[0]) ? args[0] : [];
        const needle = Array.isArray(args[1]) ? args[1] : [];
        if (needle.length === 0) return 0;
        for (let i = 0; i <= hay.length - needle.length; i++) {
          let ok = true;
          for (let j = 0; j < needle.length; j++) {
            if (!lslEquals(hay[i + j], needle[j])) {
              ok = false;
              break;
            }
          }
          if (ok) return i;
        }
        return -1;
      }
      case "llListSort": {
        const list = Array.isArray(args[0]) ? args[0].map(cloneLslValue) : [];
        const stride = Math.max(1, lslToInteger(args[1]));
        const asc = lslToBoolean(args[2]);
        const chunks: LslValue[][] = [];
        for (let i = 0; i < list.length; i += stride) {
          chunks.push(list.slice(i, i + stride));
        }
        chunks.sort((a, b) => {
          const cmp = lslToString(a[0]).localeCompare(lslToString(b[0]), undefined, { numeric: true });
          return asc ? cmp : -cmp;
        });
        return chunks.flat();
      }
      case "llListRandomize": {
        const list = Array.isArray(args[0]) ? args[0].map(cloneLslValue) : [];
        const stride = Math.max(1, lslToInteger(args[1]));
        const chunks: LslValue[][] = [];
        for (let i = 0; i < list.length; i += stride) {
          chunks.push(list.slice(i, i + stride));
        }
        for (let i = chunks.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [chunks[i], chunks[j]] = [chunks[j], chunks[i]];
        }
        return chunks.flat();
      }

      // JSON
      case "llJsonGetValue":
        return lslJsonGetValue(lslToString(args[0]), Array.isArray(args[1]) ? args[1] : []);
      case "llJsonSetValue":
        return lslJsonSetValue(lslToString(args[0]), Array.isArray(args[1]) ? args[1] : [], args[2]);
      case "llJson2List": {
        try {
          const parsed = JSON.parse(lslToString(args[0]));
          const toLslJsonValue = (value: unknown): LslValue => {
            if (value === null || value === undefined) return "";
            if (typeof value === "boolean") return value ? 1 : 0;
            if (typeof value === "number" || typeof value === "string") return value;
            return JSON.stringify(value);
          };
          if (Array.isArray(parsed)) return parsed.map(toLslJsonValue);
          if (parsed && typeof parsed === "object") {
            const result: LslValue[] = [];
            for (const [key, value] of Object.entries(parsed)) {
              result.push(key, toLslJsonValue(value));
            }
            return result;
          }
          return [toLslJsonValue(parsed)];
        } catch {
          return [];
        }
      }
      case "llList2Json": {
        const jsonType = lslToString(args[0]);
        const list = Array.isArray(args[1]) ? args[1] : [];
        if (jsonType === LSL_CONSTANTS.JSON_ARRAY) {
          return JSON.stringify(list);
        }
        const obj: Record<string, unknown> = {};
        for (let i = 0; i + 1 < list.length; i += 2) {
          obj[lslToString(list[i])] = list[i + 1];
        }
        return JSON.stringify(obj);
      }

      // Encoding / URL
      case "llStringToBase64":
        return btoa(unescape(encodeURIComponent(lslToString(args[0]))));
      case "llBase64ToString":
        try {
          return decodeURIComponent(escape(atob(lslToString(args[0]))));
        } catch {
          return "";
        }
      case "llEscapeURL":
        return encodeURIComponent(lslToString(args[0]));
      case "llUnescapeURL":
        return decodeURIComponent(lslToString(args[0]));

      // Region / HTTP
      case "llGetRegionName":
        return this.host.callbacks.getRegionName?.() ?? "Imago Region";
      case "llGetRegionCorner":
        return makeVec(256000, 256000, 0);
      case "llHTTPRequest": {
        const url = lslToString(args[0]);
        const params = Array.isArray(args[1]) ? args[1] : [];
        const body = lslToString(args[2]);
        const reqId = `http-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
        let method = "GET";
        const headers: Record<string, string> = {};
        for (let i = 0; i + 1 < params.length; i += 2) {
          const k = lslToInteger(params[i]);
          if (k === 0) method = lslToString(params[i + 1]).toUpperCase();
          else if (k === 1) headers["Content-Type"] = lslToString(params[i + 1]);
          else if (k === 5 && i + 2 < params.length) {
            headers[lslToString(params[i + 1])] = lslToString(params[i + 2]);
            i++;
          }
        }
        const doFetch = this.host.callbacks.onHttpRequest ?? defaultBrowserFetch;
        void doFetch(url, method, headers, body).then((res) => {
          this.dispatchEvent("http_response", [reqId, res.status, [], res.body]);
        });
        return reqId;
      }

      default:
        return 0;
    }
  }

  private applyPrimParams(params: LslValue[]): void {
    let i = 0;
    while (i < params.length) {
      const rule = lslToInteger(params[i]);
      if (rule === 6 && i + 1 < params.length) {
        const v = lslToVector(params[i + 1]);
        this.host.callbacks.updateObject(this.objectId, { pos: [v.x, v.y, v.z] });
        i += 2;
      } else if (rule === 7 && i + 1 < params.length) {
        const s = lslToVector(params[i + 1]);
        this.host.callbacks.updateObject(this.objectId, { scale: [s.x, s.y, s.z] });
        i += 2;
      } else if (rule === 8 && i + 1 < params.length) {
        const r = lslToRot(params[i + 1]);
        this.host.callbacks.updateObject(this.objectId, { rot: [r.x, r.y, r.z, r.s] });
        i += 2;
      } else if (rule === 18 && i + 3 < params.length) {
        const c = lslToVector(params[i + 2]);
        const alpha = lslToFloat(params[i + 3]);
        const hex = `#${[c.x, c.y, c.z]
          .map((n) => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, "0"))
          .join("")}`;
        this.host.callbacks.updateObject(this.objectId, { color: hex, alpha });
        i += 4;
      } else if (rule === 26 && i + 3 < params.length) {
        this.host.callbacks.updateObject(this.objectId, { hoverText: lslToString(params[i + 1]) });
        i += 4;
      } else if (rule === 27 && i + 1 < params.length) {
        this.host.callbacks.updateObject(this.objectId, { name: lslToString(params[i + 1]) });
        i += 2;
      } else if (rule === 28 && i + 1 < params.length) {
        this.host.callbacks.updateObject(this.objectId, { desc: lslToString(params[i + 1]) });
        i += 2;
      } else {
        i += 1;
      }
    }
  }
}

function isBlockedLslHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  if (host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) {
    return true;
  }
  return false;
}

async function defaultBrowserFetch(
  url: string,
  method: string,
  headers: Record<string, string>,
  body: string,
): Promise<{ status: number; body: string }> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") {
      return { status: 403, body: "LSL llHTTPRequest only allows https:// URLs" };
    }
    if (typeof window !== "undefined" && parsed.origin === window.location.origin) {
      return { status: 403, body: "LSL llHTTPRequest cannot target same-origin APIs" };
    }
    if (isBlockedLslHost(parsed.hostname)) {
      return { status: 403, body: "LSL llHTTPRequest blocked private or loopback host" };
    }
    const res = await fetch(parsed.toString(), {
      method,
      headers,
      credentials: "omit",
      body: method === "GET" || method === "HEAD" ? undefined : body,
    });
    const text = await res.text();
    return { status: res.status, body: text };
  } catch (err) {
    return { status: 499, body: String(err) };
  }
}

function parseLslStringToList(
  src: string,
  seps: string[],
  spacers: string[],
  keepNulls: boolean,
): string[] {
  const tokens = [...seps.map((s) => ({ s, spacer: false })), ...spacers.map((s) => ({ s, spacer: true }))]
    .filter((t) => t.s.length > 0);
  if (tokens.length === 0) return src || keepNulls ? [src] : [];

  const result: string[] = [];
  let buf = "";
  let i = 0;
  while (i < src.length) {
    let matched: { s: string; spacer: boolean } | null = null;
    for (const tok of tokens) {
      if (src.startsWith(tok.s, i)) {
        matched = tok;
        break;
      }
    }
    if (matched) {
      if (buf.length > 0 || keepNulls) result.push(buf);
      buf = "";
      if (matched.spacer) result.push(matched.s);
      i += matched.s.length;
    } else {
      buf += src[i];
      i++;
    }
  }
  if (buf.length > 0 || keepNulls) result.push(buf);
  return result;
}

function lslJsonGetValue(jsonStr: string, specifiers: LslValue[]): string {
  try {
    let cur: unknown = JSON.parse(jsonStr);
    for (const spec of specifiers) {
      if (cur === null || cur === undefined) return String(LSL_CONSTANTS.JSON_INVALID);
      if (Array.isArray(cur)) {
        const idx = lslToInteger(spec);
        if (idx < 0 || idx >= cur.length) return String(LSL_CONSTANTS.JSON_INVALID);
        cur = cur[idx];
      } else if (typeof cur === "object") {
        const key = lslToString(spec);
        if (!(key in (cur as Record<string, unknown>))) return String(LSL_CONSTANTS.JSON_INVALID);
        cur = (cur as Record<string, unknown>)[key];
      } else {
        return String(LSL_CONSTANTS.JSON_INVALID);
      }
    }
    if (cur === null) return String(LSL_CONSTANTS.JSON_NULL);
    if (cur === true) return String(LSL_CONSTANTS.JSON_TRUE);
    if (cur === false) return String(LSL_CONSTANTS.JSON_FALSE);
    if (typeof cur === "object") return JSON.stringify(cur);
    return String(cur);
  } catch {
    return String(LSL_CONSTANTS.JSON_INVALID);
  }
}

function lslJsonSetValue(jsonStr: string, specifiers: LslValue[], value: LslValue): string {
  try {
    const root: unknown = jsonStr ? JSON.parse(jsonStr) : {};
    if (specifiers.length === 0) return JSON.stringify(value);
    let cur: unknown = root;
    for (let i = 0; i < specifiers.length - 1; i++) {
      const k = typeof cur === "object" && Array.isArray(cur) ? lslToInteger(specifiers[i]) : lslToString(specifiers[i]);
      cur = (cur as Record<string | number, unknown>)[k];
    }
    const last = specifiers[specifiers.length - 1];
    if (Array.isArray(cur)) {
      const idx = lslToInteger(last);
      if (idx === -1) cur.push(value);
      else cur[idx] = value;
    } else if (cur && typeof cur === "object") {
      (cur as Record<string, unknown>)[lslToString(last)] = value;
    }
    return JSON.stringify(root);
  } catch {
    return String(LSL_CONSTANTS.JSON_INVALID);
  }
}

export class LslHostManager {
  private scripts = new Map<string, LslScriptInstance>();
  private listeners = new Map<number, LslListenerRecord>();
  private timers = new Map<string, ReturnType<typeof setInterval>>();
  private listenQueue: Array<{
    scriptId: string;
    channel: number;
    senderName: string;
    senderId: string;
    message: string;
  }> = [];
  private listenFlushScheduled = false;
  private nextListenHandle = 1;

  constructor(public readonly callbacks: LslHostCallbacks) {}

  public registerScript(scriptId: string, objectId: string, source: string): LslScriptInstance {
    this.unregisterScript(scriptId);
    const inst = new LslScriptInstance(scriptId, objectId, source, this);
    this.scripts.set(scriptId, inst);
    inst.dispatchEvent("state_entry", []);
    return inst;
  }

  public unregisterScript(scriptId: string): void {
    this.removeScriptListeners(scriptId);
    this.setScriptTimer(scriptId, 0);
    this.scripts.delete(scriptId);
  }

  public getScript(scriptId: string): LslScriptInstance | undefined {
    return this.scripts.get(scriptId);
  }

  public getScriptsForObject(objectId: string): LslScriptInstance[] {
    return [...this.scripts.values()].filter((s) => s.objectId === objectId);
  }

  public addListener(
    scriptId: string,
    channel: number,
    nameFilter: string,
    idFilter: string,
    messageFilter: string,
  ): number {
    let activeForScript = 0;
    for (const rec of this.listeners.values()) {
      if (rec.scriptId === scriptId) activeForScript += 1;
    }
    if (activeForScript >= MAX_LISTENERS_PER_SCRIPT) {
      return 0;
    }
    const handle = this.nextListenHandle++;
    this.listeners.set(handle, {
      handle,
      scriptId,
      channel,
      nameFilter,
      idFilter,
      messageFilter,
      active: true,
    });
    return handle;
  }

  public setListenerActive(handle: number, active: boolean): void {
    const rec = this.listeners.get(handle);
    if (rec) rec.active = active;
  }

  public removeListener(handle: number): void {
    this.listeners.delete(handle);
  }

  public removeScriptListeners(scriptId: string): void {
    for (const [handle, rec] of this.listeners.entries()) {
      if (rec.scriptId === scriptId) this.listeners.delete(handle);
    }
  }

  public setScriptTimer(scriptId: string, intervalSeconds: number): void {
    const prev = this.timers.get(scriptId);
    if (prev) {
      clearInterval(prev);
      this.timers.delete(scriptId);
    }
    if (intervalSeconds <= 0) return;
    const ms = Math.max(50, Math.round(intervalSeconds * 1000));
    const timer = setInterval(() => {
      const inst = this.scripts.get(scriptId);
      if (!inst) {
        clearInterval(timer);
        this.timers.delete(scriptId);
        return;
      }
      inst.dispatchEvent("timer", []);
    }, ms);
    this.timers.set(scriptId, timer);
  }

  public say(
    channel: number,
    senderName: string,
    senderId: string,
    message: string,
    mode: "say" | "whisper" | "shout" | "owner" | "region",
  ): void {
    this.callbacks.onSay(channel, senderName, senderId, message, mode);
    if (mode !== "owner") {
      this.dispatchListen(channel, senderName, senderId, message);
    }
  }

  public dispatchListen(
    channel: number,
    senderName: string,
    senderId: string,
    message: string,
  ): void {
    for (const rec of [...this.listeners.values()]) {
      if (!rec.active) continue;
      if (rec.channel !== channel) continue;
      if (rec.nameFilter && rec.nameFilter !== senderName) continue;
      if (rec.idFilter && rec.idFilter !== NULL_KEY && rec.idFilter !== senderId) continue;
      if (rec.messageFilter && rec.messageFilter !== message) continue;
      const inst = this.scripts.get(rec.scriptId);
      if (!inst || inst.objectId === senderId) continue;
      let queuedForScript = 0;
      for (const item of this.listenQueue) {
        if (item.scriptId === rec.scriptId) queuedForScript += 1;
      }
      if (queuedForScript >= MAX_EVENT_QUEUE_PER_SCRIPT) continue;
      this.listenQueue.push({
        scriptId: rec.scriptId,
        channel,
        senderName,
        senderId,
        message,
      });
    }
    if (!this.listenFlushScheduled && this.listenQueue.length > 0) {
      this.listenFlushScheduled = true;
      queueMicrotask(() => this.flushListenQueue());
    }
  }

  private flushListenQueue(): void {
    this.listenFlushScheduled = false;
    let processed = 0;
    while (this.listenQueue.length > 0 && processed < MAX_LISTEN_DISPATCH_PER_TICK) {
      const next = this.listenQueue.shift()!;
      const inst = this.scripts.get(next.scriptId);
      if (!inst) continue;
      processed += 1;
      inst.dispatchEvent("listen", [
        next.channel,
        next.senderName,
        next.senderId,
        next.message,
      ]);
    }
    if (this.listenQueue.length > 0 && !this.listenFlushScheduled) {
      this.listenFlushScheduled = true;
      setTimeout(() => this.flushListenQueue(), 0);
    }
  }

  public dispatchTouch(
    objectId: string,
    avatarId: string,
    avatarName: string,
    avatarPos: [number, number, number] = [0, 0, 0],
  ): void {
    const detected: DetectedAgentContext[] = [
      { key: avatarId, name: avatarName, pos: avatarPos, rot: [0, 0, 0, 1], touchFace: 0 },
    ];
    for (const inst of this.getScriptsForObject(objectId)) {
      inst.dispatchEvent("touch_start", [1], detected);
      inst.dispatchEvent("touch_end", [1], detected);
    }
  }

  public dispatchChanged(objectId: string, changeMask: number): void {
    for (const inst of this.getScriptsForObject(objectId)) {
      inst.dispatchEvent("changed", [changeMask]);
    }
  }

  public dispatchCollisionStart(
    objectId: string,
    avatarId: string,
    avatarName: string,
    avatarPos: [number, number, number] = [0, 0, 0],
  ): void {
    const detected: DetectedAgentContext[] = [
      { key: avatarId, name: avatarName, pos: avatarPos, rot: [0, 0, 0, 1] },
    ];
    for (const inst of this.getScriptsForObject(objectId)) {
      inst.dispatchEvent("collision_start", [1], detected);
    }
  }

  public dispatchLinkMessage(
    objectId: string,
    senderNum: number,
    num: number,
    str: string,
    id: string,
  ): void {
    for (const inst of this.getScriptsForObject(objectId)) {
      inst.dispatchEvent("link_message", [senderNum, num, str, id]);
    }
  }

  public dispose(): void {
    for (const timer of this.timers.values()) clearInterval(timer);
    this.timers.clear();
    this.listeners.clear();
    this.scripts.clear();
  }
}
