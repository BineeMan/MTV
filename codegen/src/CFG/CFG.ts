import type { IRInstruction } from "../IR/IR.js";


export interface BasicBlock {
    id: string;
    label?: string; // Имя метки, если блок начинается с LabelIRInstruction
    instructions: IRInstruction[];
    predecessors: BasicBlock[];
    successors: BasicBlock[];
}

export interface CFG {
    functionName: string;
    entry: BasicBlock;
    blocks: BasicBlock[];
}