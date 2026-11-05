import fs from "node:fs";
import path from "node:path";
import { inspect } from "node:util";

import { rulesFunny, asciiAlphabet } from "../../global/GlobalVars.js";
import { LexerEngine } from "../../lexer/src/LexerEngine.js";
import { TokenType } from "../../lexer/src/Types/TokenType.js";
import { FunnyParser } from "../../parser/src/Ast/FunnyParser.js";
import { CFGBuilder } from "./CFG/CFGBuilder.js";
import { CFGPrinter } from "./CFG/CFGPrinter.js";
import { IRGenerator } from "./IR/IRGenerator.js";
import { IRPrinter } from "./IR/IRPrinter.js";
import { InterferencePrinter } from "./Optimization/InterferencePrinter.js";
import { LocalOptimizer } from "./Optimization/LocalOptimizer.js";
import { RegisterAllocator } from "./Optimization/RegisterAllocator.js";

// Импорты компонентов пайплайна W4

// 1. Инициализация лексера
const skipTokens = new Set([TokenType.COMMENT, TokenType.WS]);
const lexer = new LexerEngine(rulesFunny, asciiAlphabet, skipTokens);

// Пример тестовой программы с вычислениями, ветвлением и константами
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

// 2. Лексический и синтаксический анализ (AST)
const tokens = lexer.tokenize(code);
const funnyParser = new FunnyParser(tokens);
const ast = funnyParser.parse();

// 3. Инициализация модулей пайплайна
const irGenerator = new IRGenerator();
const cfgBuilder = new CFGBuilder();
const optimizer = new LocalOptimizer({
    constantFolding: true,
    algebraicSimplification: true,
    dce: true,
});
const allocator = new RegisterAllocator();

// Папка для вывода сохраненных файлов
const outputDir = path.resolve(process.cwd(), "codegen/out");
if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
}

// 4. Запуск генерации IR
const irFunctions = irGenerator.generateModule(ast);

for (const fn of irFunctions) {
    console.log(`\n========================================`);
    console.log(`  Пайплайн W4: Функция ${fn.name}`);
    console.log(`========================================\n`);

    // --- ШАГ A: Исходный IR ---
    console.log("--- [1] Исходный IR (до оптимизаций) ---");
    const rawIRText = IRPrinter.printFunction(fn);
    console.log(rawIRText);
    fs.writeFileSync(path.join(outputDir, `${fn.name}_raw.ir`), rawIRText);

    // --- ШАГ B: Построение исходного CFG ---
    let cfg = cfgBuilder.buildCFG(fn);
    const rawDot = CFGPrinter.toDOT(cfg);
    fs.writeFileSync(path.join(outputDir, `${fn.name}_cfg_raw.dot`), rawDot);

    // --- ШАГ C: Применение локальных оптимизаций ---
    cfg = optimizer.optimizeCFG(cfg);

    console.log("\n--- [2] Оптимизированный CFG (DOT формат) ---");
    const optDot = CFGPrinter.toDOT(cfg);
    console.log(optDot);
    fs.writeFileSync(path.join(outputDir, `${fn.name}_cfg_opt.dot`), optDot);

    // --- ШАГ D: Вывод оптимизированного IR ---
    console.log("\n--- [3] Оптимизированный IR ---");
    const optInstructions = cfg.blocks.flatMap((b) => b.instructions);
    const optFn = { ...fn, instructions: optInstructions };
    const optIRText = IRPrinter.printFunction(optFn);
    console.log(optIRText);
    fs.writeFileSync(path.join(outputDir, `${fn.name}_opt.ir`), optIRText);

    // --- ШАГ E: Анализ живости и раскраска графа конфликтов ---
    const allocation = allocator.allocate(cfg);

    console.log("\n--- [4] Граф конфликтов (DOT формат) ---");
    const interferenceDot = InterferencePrinter.toDOT(allocation);
    console.log(interferenceDot);
    fs.writeFileSync(path.join(outputDir, `${fn.name}_interference.dot`), interferenceDot);

    // --- ШАГ F: Вывод метрик раскраски ---
    console.log("\n--- [5] Метрики распределения регистров ---");
    console.log(`Число временных и локальных переменных до/после: ${allocation.graph.size}`);
    console.log(`Итоговое число цветов (необходимых регистров JVM): ${allocation.numColors}`);
    console.log("\nНазначение регистров:");
    for (const [variable, color] of allocation.coloring) {
        console.log(`  ${variable} -> R${color}`);
    }
}

console.log(`\nРезультаты записаны в папку: ${outputDir}`);