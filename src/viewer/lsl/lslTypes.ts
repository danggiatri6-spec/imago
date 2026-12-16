export type LslTypeName =
  | "integer"
  | "float"
  | "string"
  | "key"
  | "vector"
  | "rotation"
  | "list"
  | "void";

export interface LslVector {
  readonly kind: "vector";
  x: number;
  y: number;
  z: number;
}

export interface LslRot {
  readonly kind: "rotation";
  x: number;
  y: number;
  z: number;
  s: number;
}

export type LslPrimitiveValue = number | string | LslVector | LslRot;
export type LslValue = LslPrimitiveValue | LslValue[];

export interface LslParam {
  type: LslTypeName;
  name: string;
}

export interface LslVarDecl {
  kind: "var";
  type: LslTypeName;
  name: string;
  init?: LslExpr;
}

export interface LslFunctionDecl {
  kind: "function";
  returnType: LslTypeName;
  name: string;
  params: LslParam[];
  body: LslBlockStmt;
}

export interface LslEventHandler {
  name: string;
  params: LslParam[];
  body: LslBlockStmt;
}

export interface LslStateDecl {
  name: string;
  events: Record<string, LslEventHandler>;
}

export interface LslProgramAst {
  globals: LslVarDecl[];
  functions: Record<string, LslFunctionDecl>;
  states: Record<string, LslStateDecl>;
}

export type LslStmt =
  | LslBlockStmt
  | LslVarDecl
  | { kind: "expr"; expr: LslExpr }
  | { kind: "if"; cond: LslExpr; thenBranch: LslStmt; elseBranch?: LslStmt }
  | { kind: "while"; cond: LslExpr; body: LslStmt }
  | { kind: "doWhile"; body: LslStmt; cond: LslExpr }
  | { kind: "for"; init?: LslExpr[]; cond?: LslExpr; step?: LslExpr[]; body: LslStmt }
  | { kind: "return"; value?: LslExpr }
  | { kind: "state"; target: string }
  | { kind: "jump"; label: string }
  | { kind: "label"; label: string }
  | { kind: "empty" };

export interface LslBlockStmt {
  kind: "block";
  statements: LslStmt[];
}

export type LslExpr =
  | { kind: "literal"; type: "integer" | "float" | "string"; value: number | string }
  | { kind: "vector"; x: LslExpr; y: LslExpr; z: LslExpr }
  | { kind: "rotation"; x: LslExpr; y: LslExpr; z: LslExpr; s: LslExpr }
  | { kind: "list"; items: LslExpr[] }
  | { kind: "ident"; name: string }
  | { kind: "member"; target: LslExpr; field: "x" | "y" | "z" | "s" }
  | { kind: "cast"; targetType: LslTypeName; expr: LslExpr }
  | { kind: "unary"; op: "!" | "-" | "+" | "~" | "++" | "--"; expr: LslExpr; postfix?: boolean }
  | { kind: "binary"; op: string; left: LslExpr; right: LslExpr }
  | { kind: "assign"; op: string; target: LslExpr; value: LslExpr }
  | { kind: "call"; name: string; args: LslExpr[] };

export interface LslListenerRecord {
  handle: number;
  scriptId: string;
  channel: number;
  nameFilter: string;
  idFilter: string;
  messageFilter: string;
  active: boolean;
}

export interface LslHostCallbacks {
  getObjectInfo: (objectId: string) => {
    id: string;
    name: string;
    desc: string;
    ownerId: string;
    ownerName: string;
    pos: [number, number, number];
    rot: [number, number, number, number];
    scale: [number, number, number];
    color: string;
    alpha: number;
    hoverText: string;
    linkNumber: number;
    primCount: number;
  };
  updateObject: (
    objectId: string,
    patch: Partial<{
      name: string;
      desc: string;
      pos: [number, number, number];
      rot: [number, number, number, number];
      scale: [number, number, number];
      color: string;
      alpha: number;
      hoverText: string;
    }>,
  ) => void;
  onSay: (channel: number, senderName: string, senderId: string, message: string, mode: "say" | "whisper" | "shout" | "owner" | "region") => void;
  onDialog: (params: {
    objectId: string;
    objectName: string;
    ownerName: string;
    targetAvatarId: string;
    channel: number;
    message: string;
    buttons: string[];
  }) => void;
  onTextBox?: (params: {
    objectId: string;
    objectName: string;
    targetAvatarId: string;
    channel: number;
    message: string;
  }) => void;
  onStartAnimation?: (avatarId: string, animName: string) => void;
  onStopAnimation?: (avatarId: string, animName: string) => void;
  onUnSit?: (avatarId: string) => void;
  onLoadUrl?: (avatarId: string, message: string, url: string) => void;
  onHttpRequest?: (
    url: string,
    method: string,
    headers: Record<string, string>,
    body: string,
  ) => Promise<{ status: number; body: string }>;
  getRegionName?: () => string;
  getAvatarInfo?: (avatarId: string) => { name: string; pos: [number, number, number] } | null;
}
