import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { asciiAlphabet, rulesFunny, skipTokens } from "../../global/GlobalVars.js";
import { LexerEngine } from "../../lexer/src/LexerEngine.js";
import { FunnyParser } from "../../parser/src/Ast/FunnyParser.js";
import { SemanticAnalyzer } from "../../semantics/src/semantic_check/SemanticAnalyzer.js";
import { CFGBuilder } from "./CFG/CFGBuilder.js";
import { IRGenerator } from "./IR/IRGenerator.js";
import { JasminEmitter } from "./JVM/JasminEmitter.js";
import { LocalOptimizer } from "./Optimization/LocalOptimizer.js";

export interface CompileOptions {
    className?: string;
    optimize?: boolean;
    jasminJarPath?: string;
    runtimeAsserts?: boolean;
}

export interface CompileResult {
    className: string;
    jasminSource: string;
    classBytes: Uint8Array;
}

export interface RunResult {
    exitCode: number;
    stdout: string;
    stderr: string;
}

export function emitJasminFromSource(
    source: string,
    options: Pick<CompileOptions, "className" | "optimize" | "runtimeAsserts"> = {}
): { className: string; jasminSource: string } {

    const className = options.className ?? "Main";
    const optimize = options.optimize ?? true;
    const runtimeAsserts = options.runtimeAsserts ?? false;

    const lexer = new LexerEngine(rulesFunny, asciiAlphabet, skipTokens);
    const tokens = lexer.tokenize(source);

    const parser = new FunnyParser(tokens);
    const ast = parser.parse();

    const analyzer = new SemanticAnalyzer();
    const errors = analyzer.analyzeAndInferModule(ast);
    if (errors.length > 0) {
        const msg = errors.map((e) => `${e.message} at ${e.position}`).join("\n");
        throw new Error(`Semantic analysis failed:\n${msg}`);
    }

    const irGen = new IRGenerator();
    const irFunctions = irGen.generateModule(ast);

    const cfgBuilder = new CFGBuilder();
    const optimizer = new LocalOptimizer({
        constantFolding: optimize,
        algebraicSimplification: optimize,
        dce: optimize,
    });

    const cfgs = irFunctions.map((fn) => {
        const cfg = cfgBuilder.buildCFG(fn);
        return optimize ? optimizer.optimizeCFG(cfg) : cfg;
    });

    const emitter = new JasminEmitter(className, { runtimeAsserts });
    const jasminSource = emitter.emitModule(irFunctions, cfgs);

    return { className, jasminSource };
}

export function compileFunnySource(
    source: string,
    options: CompileOptions = {}
): CompileResult {
    const { className, jasminSource } = emitJasminFromSource(source, options);
    const jasminJar = path.resolve(
        options.jasminJarPath ?? path.join(process.cwd(), "runtime/jasmin.jar")
    );

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "funny-jasmin-"));
    try {
        const jFile = path.join(tmpDir, `${className}.j`);
        fs.writeFileSync(jFile, jasminSource, "utf-8");

        const res = spawnSync("java", ["-jar", jasminJar, "-d", tmpDir, jFile], {
            encoding: "utf-8",
            timeout: 10_000,
        });

        if (res.status !== 0) {
            throw new Error(
                `Jasmin failed (exit ${res.status}):\n${res.stderr}\n${res.stdout}\n--- Jasmin source ---\n${jasminSource}`
            );
        }

        const classFile = path.join(tmpDir, `${className}.class`);
        const classBytes = new Uint8Array(fs.readFileSync(classFile));

        return { className, jasminSource, classBytes };
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

export function compileAndRunOnJvm(
    source: string,
    options: CompileOptions & { runtimeJarPath?: string; programArgs?: string[] } = {}
): RunResult {
    const { className, classBytes } = compileFunnySource(source, options);
    const runtimeJar = path.resolve(
        options.runtimeJarPath ?? path.join(process.cwd(), "runtime/funny-runtime.jar")
    );

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "funny-jvm-"));
    try {
        const classFile = path.join(tmpDir, `${className}.class`);
        fs.writeFileSync(classFile, classBytes);

        const sep = process.platform === "win32" ? ";" : ":";
        const classpath = `${tmpDir}${sep}${runtimeJar}`;

        const res = spawnSync("java", ["-cp", classpath, className, ...(options.programArgs ?? [])], {
            encoding: "utf-8",
            timeout: 10_000,
        });

        return {
            exitCode: res.status ?? 1,
            stdout: res.stdout ?? "",
            stderr: res.stderr ?? "",
        };
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}