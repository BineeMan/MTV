import fs from "node:fs";
import path from "node:path";
import { compileAndRunOnJvm, compileFunnySource } from "./Compiler.js";

function main() {
    const args = process.argv.slice(2);
    if (args.length === 0) {
        console.error("Usage: tsx codegen/src/cli.ts <file.funny> [-o <outDir>] [--emit-j] [--runtime-asserts] [--run]");
        process.exit(1);
    }

    const ddIdx = args.indexOf("--");
    const cliFlags = ddIdx === -1 ? args : args.slice(0, ddIdx);
    const programArgs = ddIdx === -1 ? [] : args.slice(ddIdx + 1);

    const inputFile = cliFlags[0]!;
    const shouldRun = cliFlags.includes("--run");
    const emitJ = cliFlags.includes("--emit-j");
    const runtimeAsserts = cliFlags.includes("--runtime-asserts");
    const outIdx = cliFlags.indexOf("-o");
    const outDir = outIdx !== -1 && cliFlags[outIdx + 1] ? cliFlags[outIdx + 1]! : process.cwd();


    const source = fs.readFileSync(inputFile, "utf-8");
    const className = path.basename(inputFile, path.extname(inputFile));

    const { jasminSource, classBytes } = compileFunnySource(source, {
        className,
        optimize: true,
        runtimeAsserts,
    });

    fs.mkdirSync(outDir, { recursive: true });

    if (emitJ) {
        const outJPath = path.join(outDir, `${className}.j`);
        fs.writeFileSync(outJPath, jasminSource, "utf-8");
        console.log(`Generated Jasmin: ${outJPath}`);
    }

    const outClassPath = path.join(outDir, `${className}.class`);
    fs.writeFileSync(outClassPath, classBytes);
    console.log(`Generated Class:  ${outClassPath}`);

    if (shouldRun) {
        const res = compileAndRunOnJvm(source, {
            className,
            optimize: true,
            runtimeAsserts,
            programArgs
        });
        if (res.stdout) process.stdout.write(res.stdout);
        if (res.stderr) process.stderr.write(res.stderr);
        process.exit(res.exitCode);
    }
}

main();