import type {
    IRFunction,
    IRInstruction,
    IROperand,
    IRDestOperand,
} from "../IR/IR.js"

import type { BasicBlock, CFG } from "./../CFG/CFG.js";

export interface OptimizationOptions {
    constantFolding: boolean;
    algebraicSimplification: boolean;
    dce: boolean; // Dead Code Elimination
}

export class LocalOptimizer {
    constructor(private options: OptimizationOptions) { }

    public optimizeCFG(cfg: CFG): CFG {
        for (const block of cfg.blocks) {
            this.optimizeBlock(block);
        }
        return cfg;
    }

    public optimizeBlock(block: BasicBlock): void {
        let changed = true;

        // Крутим оптимизации до достижения фиксированной точки (пока есть изменения)
        while (changed) {
            changed = false;
            const newInstructions: IRInstruction[] = [];
            const env = new Map<string, number | boolean>(); // Карта известных констант (var/temp -> value)
            
            for (let i = 0; i < block.instructions.length; i++) {
                let inst = block.instructions[i]!;

                // 1. Constant Propagation (подстановка известных констант в операнды)
                if (this.options.constantFolding) {
                    inst = this.propagateConstants(inst, env);
                }

                // 2. Constant Folding & Algebraic Simplification
                if (this.options.constantFolding || this.options.algebraicSimplification) {
                    inst = this.simplifyInstruction(inst);
                }

                // Запоминаем, если инструкция явно присвоила константу
                if (inst.kind === "assign" && inst.src.kind === "const") {
                    const key = this.getOperandKey(inst.target);
                    env.set(key, inst.src.value);
                } else if (inst.kind === "assign" || inst.kind === "binary" || inst.kind === "unary" || inst.kind === "array_get") {
                    const key = this.getOperandKey(inst.target);
                    env.delete(key);
                } else if (inst.kind === "call") {
                    for (const t of inst.targets) {
                        env.delete(this.getOperandKey(t));
                    }
                }

                newInstructions.push(inst);
            }

            // 3. Local Dead Code Elimination (DCE)
            let finalInstructions = newInstructions;
            if (this.options.dce) {
                const dceResult = this.eliminateDeadCode(newInstructions);
                if (dceResult.length !== newInstructions.length) {
                    changed = true;
                }
                finalInstructions = dceResult;
            }

            if (finalInstructions.length !== block.instructions.length) {
                changed = true;
            }

            block.instructions = finalInstructions;
        }
    }

    // --- 1. Constant Propagation ---

    private propagateConstants(inst: IRInstruction, env: Map<string, number | boolean>): IRInstruction {
        const resolve = (op: IROperand): IROperand => {
            if (op.kind === "const") return op;
            const key = this.getOperandKey(op);
            if (env.has(key)) {
                return { kind: "const", value: env.get(key)! };
            }
            return op;
        };

        switch (inst.kind) {
            case "assign":
                return { ...inst, src: resolve(inst.src) };
            case "binary":
                return { ...inst, left: resolve(inst.left), right: resolve(inst.right) };
            case "unary":
                return { ...inst, operand: resolve(inst.operand) };
            case "jump_if_false":
                return { ...inst, cond: resolve(inst.cond) };
            case "assert":
            case "assume":
                return { ...inst, cond: resolve(inst.cond) };
            default:
                return inst;
        }
    }

    // --- 2. Folding & Simplification ---

    private simplifyInstruction(inst: IRInstruction): IRInstruction {
        if (inst.kind === "binary") {
            const { op, left, right, target } = inst;

            // Constant Folding (вычисление бинарных операций над двумя константами)
            if (left.kind === "const" && right.kind === "const" && this.options.constantFolding) {
                if (typeof left.value === "number" && typeof right.value === "number") {
                    let res: number | boolean | null = null;
                    if (op === "+") res = left.value + right.value;
                    if (op === "-") res = left.value - right.value;
                    if (op === "*") res = left.value * right.value;
                    if (op === "/" && right.value !== 0) res = Math.floor(left.value / right.value);
                    if (op === "==") res = left.value === right.value;
                    if (op === "!=") res = left.value !== right.value;
                    if (op === "<") res = left.value < right.value;
                    if (op === "<=") res = left.value <= right.value;
                    if (op === ">") res = left.value > right.value;
                    if (op === ">=") res = left.value >= right.value;

                    if (res !== null) {
                        return { kind: "assign", target, src: { kind: "const", value: res } };
                    }
                }
            }

            // Algebraic Simplifications (алгебраические упрощения)
            if (this.options.algebraicSimplification) {
                // x + 0 -> x, x - 0 -> x
                if ((op === "+" || op === "-") && right.kind === "const" && right.value === 0) {
                    return { kind: "assign", target, src: left };
                }
                // 0 + x -> x
                if (op === "+" && left.kind === "const" && left.value === 0) {
                    return { kind: "assign", target, src: right };
                }
                // x * 1 -> x
                if (op === "*" && right.kind === "const" && right.value === 1) {
                    return { kind: "assign", target, src: left };
                }
                // 1 * x -> x
                if (op === "*" && left.kind === "const" && left.value === 1) {
                    return { kind: "assign", target, src: right };
                }
                // x * 0 -> 0, 0 * x -> 0
                if (op === "*" && ((right.kind === "const" && right.value === 0) || (left.kind === "const" && left.value === 0))) {
                    return { kind: "assign", target, src: { kind: "const", value: 0 } };
                }
            }
        }

        // Unary Folding (not true -> false, -(-5) -> 5)
        if (inst.kind === "unary" && inst.operand.kind === "const" && this.options.constantFolding) {
            if (inst.op === "-" && typeof inst.operand.value === "number") {
                return { kind: "assign", target: inst.target, src: { kind: "const", value: -inst.operand.value } };
            }
            if (inst.op === "not" && typeof inst.operand.value === "boolean") {
                return { kind: "assign", target: inst.target, src: { kind: "const", value: !inst.operand.value } };
            }
        }

        return inst;
    }

    // --- 3. Local Dead Code Elimination ---

    private eliminateDeadCode(instructions: IRInstruction[]): IRInstruction[] {
        // Собираем все операнды, которые ЧИТАЮТСЯ в блоке
        const used = new Set<string>();

        for (const inst of instructions) {
            this.getReadOperands(inst).forEach((op) => {
                used.add(this.getOperandKey(op));
            });
        }

        // Удаляем инструкции `target = ...`, если `target` — это временная переменная (temp),
        // которая нигде дальше в блоке не читается (и вызов не имеет side-effects).
        return instructions.filter((inst) => {
            if (inst.kind === "assign" || inst.kind === "binary" || inst.kind === "unary" || inst.kind === "array_get") {
                if (inst.target.kind === "temp") {
                    const key = this.getOperandKey(inst.target);
                    if (!used.has(key)) {
                        return false; // Удаляем мертвый код
                    }
                }
            }
            return true;
        });
    }

    // --- Helpers ---

    private getReadOperands(inst: IRInstruction): IROperand[] {
        switch (inst.kind) {
            case "assign":
                return [inst.src];
            case "binary":
                return [inst.left, inst.right];
            case "unary":
                return [inst.operand];
            case "array_get":
                return [inst.array, inst.index];
            case "jump_if_false":
            case "assert":
            case "assume":
                return [inst.cond];
            case "call":
                return inst.args;
            case "return":
                return inst.values;
            default:
                return [];
        }
    }

    private getOperandKey(op: IRDestOperand | IROperand): string {
        if (op.kind === "var") return `var_${op.name}`;
        if (op.kind === "temp") return `temp_${op.id}`;
        return `const_${op.value}`;
    }
}