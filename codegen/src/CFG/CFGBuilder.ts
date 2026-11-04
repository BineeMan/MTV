
import type { IRFunction } from "../IR/IR.js";
import type { BasicBlock, CFG } from "./CFG.ts";

export class CFGBuilder {
    public buildCFG(fn: IRFunction): CFG {
        if (fn.instructions.length === 0) {
            const emptyBlock: BasicBlock = {
                id: "block_0",
                instructions: [],
                predecessors: [],
                successors: [],
            };
            return { functionName: fn.name, entry: emptyBlock, blocks: [emptyBlock] };
        }

        // 1. Поиск лидеров
        const isLeader = new Array<boolean>(fn.instructions.length).fill(false);
        isLeader[0] = true; // Первая инструкция — всегда лидер

        // Маппинг именованных меток на индексы инструкций
        const labelIndices = new Map<string, number>();
        for (let i = 0; i < fn.instructions.length; i++) {
            const inst = fn.instructions[i]!;
            if (inst.kind === "label") {
                labelIndices.set(inst.label.name, i);
                isLeader[i] = true; // Метка всегда начинает новый блок
            }
        }

        // Отмечаем лидерские инструкции после переходов и цели прыжков
        for (let i = 0; i < fn.instructions.length; i++) {
            const inst = fn.instructions[i]!;

            if (inst.kind === "jump" || inst.kind === "jump_if_false") {
                // Цель прыжка — лидер
                const targetIdx = labelIndices.get(inst.target.name);
                if (targetIdx !== undefined) {
                    isLeader[targetIdx] = true;
                }
                // Инструкция, следующая за переходом — лидер
                if (i + 1 < fn.instructions.length) {
                    isLeader[i + 1] = true;
                }
            } else if (inst.kind === "return") {
                // Инструкция после return — лидер
                if (i + 1 < fn.instructions.length) {
                    isLeader[i + 1] = true;
                }
            }
        }

        // 2. Формирование базовых блоков
        const blocks: BasicBlock[] = [];
        const labelToBlockMap = new Map<string, BasicBlock>();
        let currentBlock: BasicBlock | null = null;
        let blockCounter = 0;

        for (let i = 0; i < fn.instructions.length; i++) {
            if (isLeader[i]) {
                if (currentBlock) {
                    blocks.push(currentBlock);
                }

                const blockId = `b${blockCounter++}`;
                const inst = fn.instructions[i]!;
                const blockLabel = inst.kind === "label" ? inst.label.name : undefined;

                if (blockLabel === undefined) {
                    currentBlock = {
                        id: blockId,
                        instructions: [],
                        predecessors: [],
                        successors: [],
                    };
                }
                else {
                    currentBlock = {
                        id: blockId,
                        label: blockLabel,
                        instructions: [],
                        predecessors: [],
                        successors: [],
                    };
                }

                if (blockLabel) {
                    labelToBlockMap.set(blockLabel, currentBlock);
                }
            }

            currentBlock!.instructions.push(fn.instructions[i]!);
        }

        if (currentBlock && !blocks.includes(currentBlock)) {
            blocks.push(currentBlock);
        }

        // 3. Построение ребер (Predecessors & Successors)
        for (let i = 0; i < blocks.length; i++) {
            const block = blocks[i]!;
            const lastInst = block.instructions[block.instructions.length - 1];

            if (!lastInst) continue;

            if (lastInst.kind === "jump") {
                // Безусловный переход
                const targetBlock = labelToBlockMap.get(lastInst.target.name);
                if (targetBlock) {
                    this.addEdge(block, targetBlock);
                }
            } else if (lastInst.kind === "jump_if_false") {
                // Условный переход: ветка 1 — по метке, ветка 2 — следующий блок (fallthrough)
                const targetBlock = labelToBlockMap.get(lastInst.target.name);
                if (targetBlock) {
                    this.addEdge(block, targetBlock);
                }
                if (i + 1 < blocks.length) {
                    this.addEdge(block, blocks[i + 1]!);
                }
            } else if (lastInst.kind === "return") {
                // Выход из функции: ребер к внутренним блокам нет
            } else {
                // Обычный проход дальше (fallthrough)
                if (i + 1 < blocks.length) {
                    this.addEdge(block, blocks[i + 1]!);
                }
            }
        }

        return {
            functionName: fn.name,
            entry: blocks[0]!,
            blocks,
        };
    }

    private addEdge(from: BasicBlock, to: BasicBlock): void {
        if (!from.successors.includes(to)) {
            from.successors.push(to);
        }
        if (!to.predecessors.includes(from)) {
            to.predecessors.push(from);
        }
    }
}