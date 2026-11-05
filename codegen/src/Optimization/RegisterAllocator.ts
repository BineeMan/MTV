import type { CFG } from "../CFG/CFG.js";
import type { IRInstruction } from "../IR/IR.js";
import { LivenessAnalyzer, type BlockLiveness } from "./LivenessAnalyzer.js";

export interface AllocationResult {
    graph: Map<string, Set<string>>; // Список смежности (граф конфликтов)
    coloring: Map<string, number>;    // Variable -> Color ID (0, 1, 2...)
    numColors: number;                // Метрика: общее число использованных цветов
}

export class RegisterAllocator {
    private analyzer = new LivenessAnalyzer();

    public allocate(cfg: CFG): AllocationResult {
        const livenessMap = this.analyzer.analyze(cfg);
        const graph = new Map<string, Set<string>>();

        const addNode = (node: string) => {
            if (!graph.has(node)) {
                graph.set(node, new Set());
            }
        };

        const addEdge = (u: string, v: string) => {
            if (u === v) return;
            addNode(u);
            addNode(v);
            graph.get(u)!.add(v);
            graph.get(v)!.add(u);
        };

        // 1. Построение графа конфликтов
        for (const block of cfg.blocks) {
            const liveness = livenessMap.get(block)!;
            let live = new Set<string>(liveness.out);

            // Все переменные, живые на выходе блока, добавляем в граф
            for (const v of live) addNode(v);

            // Проходим по инструкциям блока снизу вверх
            for (let i = block.instructions.length - 1; i >= 0; i--) {
                const inst = block.instructions[i]!;

                const written = this.analyzer.getWrittenOperands(inst);
                const read = this.analyzer.getReadOperands(inst);

                // Переменные, определяемые в этой инструкции, конфликтуют со всеми живыми
                for (const wOp of written) {
                    const wKey = this.getOperandKey(wOp);
                    if (!wKey) continue;

                    addNode(wKey);
                    for (const liveVar of live) {
                        addEdge(wKey, liveVar);
                    }
                }

                // Удаляем из live определяемые в этой инструкции переменные (DEF)
                for (const wOp of written) {
                    const wKey = this.getOperandKey(wOp);
                    if (wKey) live.delete(wKey);
                }

                // Добавляем в live читаемые операнды (USE)
                for (const rOp of read) {
                    const rKey = this.getOperandKey(rOp);
                    if (rKey) {
                        addNode(rKey);
                        live.add(rKey);
                    }
                }
            }
        }

        // 2. Жадная раскраска графа (Greedy Coloring)
        const coloring = new Map<string, number>();

        // Сортируем вершины по убыванию степени (степень = число соседей/конфликтов)
        const nodes = Array.from(graph.keys()).sort(
            (a, b) => graph.get(b)!.size - graph.get(a)!.size
        );

        for (const node of nodes) {
            const neighbors = graph.get(node)!;
            const usedColors = new Set<number>();

            for (const neighbor of neighbors) {
                if (coloring.has(neighbor)) {
                    usedColors.add(coloring.get(neighbor)!);
                }
            }

            // Находим наименьший доступный цвет
            let color = 0;
            while (usedColors.has(color)) {
                color++;
            }

            coloring.set(node, color);
        }

        const numColors = coloring.size > 0 ? Math.max(...coloring.values()) + 1 : 0;

        return { graph, coloring, numColors };
    }

    private getOperandKey(op: any): string | null {
        if (op.kind === "var") return `var:${op.name}`;
        if (op.kind === "temp") return `temp:${op.id}`;
        return null;
    }
}