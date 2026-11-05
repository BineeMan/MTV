import type { CFG, BasicBlock } from "../CFG/CFG.js";
import type { IRInstruction, IROperand, IRDestOperand } from "../IR/IR.js";

export interface BlockLiveness {
    use: Set<string>;
    def: Set<string>;
    in: Set<string>;
    out: Set<string>;
}

export class LivenessAnalyzer {
    public analyze(cfg: CFG): Map<BasicBlock, BlockLiveness> {
        const livenessMap = new Map<BasicBlock, BlockLiveness>();

        // 1. Инициализация USE и DEF для каждого блока
        for (const block of cfg.blocks) {
            const use = new Set<string>();
            const def = new Set<string>();

            for (const inst of block.instructions) {
                // Операнды чтения добавляем в USE, если они не были ранее определены в DEF
                const readOps = this.getReadOperands(inst);
                for (const op of readOps) {
                    const key = this.getOperandKey(op);
                    if (key && !def.has(key)) {
                        use.add(key);
                    }
                }

                // Операнды записи добавляем в DEF
                const writeOps = this.getWrittenOperands(inst);
                for (const op of writeOps) {
                    const key = this.getOperandKey(op);
                    if (key) {
                        def.add(key);
                    }
                }
            }

            livenessMap.set(block, {
                use,
                def,
                in: new Set<string>(),
                out: new Set<string>(),
            });
        }

        // 2. Итерационный алгоритм поиска фиксированной точки (обратный анализ)
        let changed = true;
        while (changed) {
            changed = false;

            // Идем по блокам в обратном порядке
            for (let i = cfg.blocks.length - 1; i >= 0; i--) {
                const block = cfg.blocks[i]!;
                const info = livenessMap.get(block)!;

                // OUT[B] = Union(IN[S]) по всем преемникам S
                const newOut = new Set<string>();
                for (const succ of block.successors) {
                    const succInfo = livenessMap.get(succ);
                    if (succInfo) {
                        for (const val of succInfo.in) {
                            newOut.add(val);
                        }
                    }
                }

                // IN[B] = USE[B] U (OUT[B] \ DEF[B])
                const newIn = new Set<string>(info.use);
                for (const val of newOut) {
                    if (!info.def.has(val)) {
                        newIn.add(val);
                    }
                }

                // Проверяем изменение IN или OUT
                if (!this.areSetsEqual(info.in, newIn) || !this.areSetsEqual(info.out, newOut)) {
                    info.in = newIn;
                    info.out = newOut;
                    changed = true;
                }
            }
        }

        return livenessMap;
    }

    public getReadOperands(inst: IRInstruction): IROperand[] {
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

    public getWrittenOperands(inst: IRInstruction): IRDestOperand[] {
        switch (inst.kind) {
            case "assign":
            case "binary":
            case "unary":
            case "array_get":
                return [inst.target];
            case "call":
                return inst.targets;
            default:
                return [];
        }
    }

    private getOperandKey(op: IROperand | IRDestOperand): string | null {
        if (op.kind === "var") return `var:${op.name}`;
        if (op.kind === "temp") return `temp:${op.id}`;
        return null; // Константы не участвуют в анализе живости
    }

    private areSetsEqual(a: Set<string>, b: Set<string>): boolean {
        if (a.size !== b.size) return false;
        for (const val of a) {
            if (!b.has(val)) return false;
        }
        return true;
    }
}