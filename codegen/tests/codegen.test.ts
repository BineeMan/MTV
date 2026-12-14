import { describe, it, expect } from "vitest";
import { LexerEngine } from "../../lexer/src/LexerEngine.js";
import { TokenType } from "../../lexer/src/Types/TokenType.js";
import { rulesFunny, asciiAlphabet } from "../../global/GlobalVars.js";
import { FunnyParser } from "../../parser/src/Ast/FunnyParser.js";
import { CFGBuilder } from "../src/CFG/CFGBuilder.js";
import type { IRFunction, IRInstruction } from "../src/IR/IR.js";
import { IRGenerator } from "../src/IR/IRGenerator.js";
import { LocalOptimizer } from "../src/Optimization/LocalOptimizer.js";
import { RegisterAllocator } from "../src/Optimization/RegisterAllocator.js";

// Хелпер для запуска полного пайплайна W4 над исходным кодом
function processCode(code: string, optimize: boolean = true) {
    const skipTokens = new Set([TokenType.COMMENT, TokenType.WS]);
    const lexer = new LexerEngine(rulesFunny, asciiAlphabet, skipTokens);
    const tokens = lexer.tokenize(code);
    const parser = new FunnyParser(tokens);
    const ast = parser.parse();
    
    const irGenerator = new IRGenerator();
    const functions = irGenerator.generateModule(ast);
    const fn = functions[0]!;

    const cfgBuilder = new CFGBuilder();
    let cfg = cfgBuilder.buildCFG(fn);

    const rawInstructionCount = cfg.blocks.reduce(
        (acc, b) => acc + b.instructions.length,
        0
    );

    // Сбор временных переменных до оптимизаций
    const rawTemps = new Set<number>();
    for (const block of cfg.blocks) {
        for (const inst of block.instructions) {
            collectTemps(inst, rawTemps);
        }
    }

    if (optimize) {
        const optimizer = new LocalOptimizer({
            constantFolding: true,
            algebraicSimplification: true,
            dce: true,
        });
        cfg = optimizer.optimizeCFG(cfg);
    }

    const optInstructionCount = cfg.blocks.reduce(
        (acc, b) => acc + b.instructions.length,
        0
    );

    const optTemps = new Set<number>();
    for (const block of cfg.blocks) {
        for (const inst of block.instructions) {
            collectTemps(inst, optTemps);
        }
    }

    const allocator = new RegisterAllocator();
    const allocation = allocator.allocate(cfg);

    return {
        cfg,
        allocation,
        rawInstructionCount,
        optInstructionCount,
        rawTempCount: rawTemps.size,
        optTempCount: optTemps.size,
        numColors: allocation.numColors,
        functions
    };
}

function collectTemps(inst: IRInstruction, temps: Set<number>) {
    const checkOp = (op: any) => {
        if (op && op.kind === "temp") temps.add(op.id);
    };

    switch (inst.kind) {
        case "assign":
            checkOp(inst.target);
            checkOp(inst.src);
            break;
        case "binary":
            checkOp(inst.target);
            checkOp(inst.left);
            checkOp(inst.right);
            break;
        case "unary":
            checkOp(inst.target);
            checkOp(inst.operand);
            break;
        case "array_get":
            checkOp(inst.target);
            checkOp(inst.array);
            checkOp(inst.index);
            break;
        case "jump_if_false":
        case "assert":
        case "assume":
            checkOp(inst.cond);
            break;
        case "call":
            inst.targets.forEach(checkOp);
            inst.args.forEach(checkOp);
            break;
        case "return":
            inst.values.forEach(checkOp);
            break;
    }
}

describe("W4 Pipeline Tests (IR, CFG, Local Optimizations, Liveness & Coloring)", () => {
    describe("1. Положительные примеры", () => {
        it("должен корректно генерировать IR и CFG для линейного вычислительного фрагмента", () => {
            const code = `
                main(x: int) returns r: int {
                a = x + 10;
                b = a * 2;
                r = b - 5;
                }
            `;
            const result = processCode(code, false);

            expect(result.cfg.blocks.length).toBeGreaterThan(0);
            expect(result.rawInstructionCount).toBeGreaterThan(0);
            expect(result.numColors).toBeGreaterThan(0);
            
        });

        it("должен корректно строить CFG для ветвления (if-else)", () => {
            const code = `
                main(a: int) returns r: int {
                if (a > 0) {
                    r = 1;
                } else {
                    r = 0;
                }
                }
            `;
            const result = processCode(code, true);

            // Ветвление создаёт несколько базовых блоков (entry, then, else, end)
            expect(result.cfg.blocks.length).toBeGreaterThanOrEqual(3);
            expect(result.allocation.coloring.has("var:r")).toBe(true);
        });

        it("должен корректно обрабатывать цикл while с инвариантом", () => {
            const code = `
                main(n: int) returns s: int {
                s = 0;
                i = 0;
                while (i < n) invariant i >= 0 {
                    s = s + i;
                    i = i + 1;
                }
                }
            `;
            const result = processCode(code, true);

            // Проверяем наличие ребра обратного перехода (loop back-edge)
            const hasBackEdge = result.cfg.blocks.some((b) =>
                b.successors.some((succ) => succ.id === "b0" || succ.label?.includes("while_cond"))
            );

            expect(result.cfg.blocks.length).toBeGreaterThan(1);
            expect(hasBackEdge).toBe(true);
            expect(result.numColors).toBeGreaterThan(0);
        });
    });

    describe("2. Проверка локальных оптимизаций", () => {
        it("должен сворачивать константы и выполнять алгебраические упрощения", () => {
            const code = `
                main() returns r: int {
                x = 2 + 3 * 4; // Constant folding: 2 + 12 = 14
                y = x + 0;     // Alg. simplification: x + 0 -> x
                r = y * 1;     // Alg. simplification: y * 1 -> y
                }
            `;

            const unoptimized = processCode(code, false);
            const optimized = processCode(code, true);

            // Число инструкций после свертки и упрощения должно уменьшиться
            expect(optimized.optInstructionCount).toBeLessThan(unoptimized.rawInstructionCount);

            // Проверяем, что в итоговом блоке осталась инструкция присваивания константы 14
            const firstInst = optimized.cfg.blocks[0]!.instructions[0];
            expect(firstInst?.kind).toBe("assign");
            if (firstInst?.kind === "assign") {
                expect(firstInst.src).toEqual({ kind: "const", value: 14 });
            }
        });

        it("должен удалять мертвый код (Local DCE)", () => {
            const code = `
                main(a: int) returns r: int {
                    r = 0 * (a + 5);
                }
            `;

            const unoptimized = processCode(code, false);
            const optimized = processCode(code, true);
        
            // Без оптимизаций:
            // t0 = a + 5
            // t1 = 0 * t0
            // r = t1
            // return [r]
            //
            // С оптимизациями:
            // 0 * t0 упрощается до 0, после чего t0 = a + 5 становится мертвым кодом и удаляется DCE!

            expect(optimized.optInstructionCount).toBeLessThan(unoptimized.rawInstructionCount);
            console.log(optimized.optInstructionCount)
            console.log(unoptimized.optInstructionCount)
            
        });
    });

    describe("3. Метрики (Сравнение до/после и раскраска)", () => {
        it("должен собирать и сравнивать метрики инструкций, временных переменных и цветов", () => {
            const code = `
                main(a: int) returns r: int {
                    b = a + 2 * 3;
                    if (b > 10) {
                        r = b - 5 + 0;
                    } else {
                        r = 0;
                    }
                }
            `;

            const result = processCode(code, true);

            // Метрика 1: Снижение числа инструкций за счет свёртки 2 * 3 и b - 5 + 0
            expect(result.optInstructionCount).toBeLessThan(result.rawInstructionCount);

            // Метрика 2: Снижение временных переменных (temp)
            expect(result.optTempCount).toBeLessThanOrEqual(result.rawTempCount);

            // Метрика 3: Раскраска графа конфликтов вернула корректное число цветов
            expect(result.numColors).toBeGreaterThan(0);
            expect(result.numColors).toBeLessThanOrEqual(result.allocation.graph.size);

            // Проверка отсутствия конфликтов с одинаковым цветом у смежных вершин
            for (const [node, neighbors] of result.allocation.graph) {
                const nodeColor = result.allocation.coloring.get(node);
                for (const neighbor of neighbors) {
                    const neighborColor = result.allocation.coloring.get(neighbor);
                    expect(nodeColor).not.toBe(neighborColor);
                }
            }
        });
    });
});