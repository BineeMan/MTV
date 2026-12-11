export type VarType = "int" | "int[]";

// --- Операнды ---

export interface IRVarOperand {
    kind: "var";
    name: string;
    type?: VarType;
}

export interface IRTempOperand {
    kind: "temp";
    id: number;
    type?: VarType;
}

export interface IRConstOperand {
    kind: "const";
    value: number | boolean;
}

export type IRDestOperand = IRVarOperand | IRTempOperand;
export type IROperand = IRDestOperand | IRConstOperand;

export interface IRLabel {
    name: string;
}

// --- Инструкции ---

export interface AssignIRInstruction {
    kind: "assign";
    target: IRDestOperand;
    src: IROperand;
}

export interface BinaryIRInstruction {
    kind: "binary";
    op: "+" | "-" | "*" | "/" | "==" | "!=" | "<" | "<=" | ">" | ">=" | "and" | "or";
    target: IRDestOperand;
    left: IROperand;
    right: IROperand;
}

export interface UnaryIRInstruction {
    kind: "unary";
    op: "-" | "not";
    target: IRDestOperand;
    operand: IROperand;
}

export interface ArrayGetIRInstruction {
    kind: "array_get";
    target: IRDestOperand;
    array: IROperand;
    index: IROperand;
}

export interface LabelIRInstruction {
    kind: "label";
    label: IRLabel;
}

export interface JumpIRInstruction {
    kind: "jump";
    target: IRLabel;
}

export interface JumpIfFalseIRInstruction {
    kind: "jump_if_false";
    cond: IROperand;
    target: IRLabel;
}

export interface CallIRInstruction {
    kind: "call";
    targets: IRDestOperand[];
    name: string;
    args: IROperand[];
}

export interface ReturnIRInstruction {
    kind: "return";
    values: IROperand[];
}

export interface AssertIRInstruction {
    kind: "assert";
    cond: IROperand;
}

export interface AssumeIRInstruction {
    kind: "assume";
    cond: IROperand;
}

export type IRInstruction =
    | AssignIRInstruction
    | BinaryIRInstruction
    | UnaryIRInstruction
    | ArrayGetIRInstruction
    | LabelIRInstruction
    | JumpIRInstruction
    | JumpIfFalseIRInstruction
    | CallIRInstruction
    | ReturnIRInstruction
    | AssertIRInstruction
    | AssumeIRInstruction;

export interface IRFunction {
    name: string;
    params: { name: string; type: VarType }[];
    returns: { name: string; type: VarType }[];
    locals: { name: string; type: VarType }[];
    instructions: IRInstruction[];
}