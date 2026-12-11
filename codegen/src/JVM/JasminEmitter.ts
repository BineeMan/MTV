import type { CFG } from "../CFG/CFG.js";
import type {
    IRDestOperand,
    IRFunction,
    IRInstruction,
    IROperand,
    VarType,
} from "../IR/IR.js";

interface SlotInfo {
    slot: number;
    type: VarType;
}

export interface JasminEmitterOptions {
    runtimeAsserts?: boolean;
}

export class JasminEmitter {
    private className: string;
    private runtimeAsserts: boolean;
    private functionSignatures = new Map<string, IRFunction>();
    private emittedLabels = new Set<string>();
    private cmpCounter = 0;
    private assertCounter = 0;

    constructor(className: string, options: JasminEmitterOptions = {}) {
        this.className = className;
        this.runtimeAsserts = options.runtimeAsserts ?? false;
    }

    public emitModule(functions: IRFunction[], cfgs: CFG[]): string {
        this.functionSignatures.clear();
        this.cmpCounter = 0;
        this.assertCounter = 0;

        for (const fn of functions) {
            this.functionSignatures.set(fn.name, fn);
        }

        const lines: string[] = [
            `.class public final ${this.className}`,
            `.super java/lang/Object`,
            ``,
            ...this.emitDefaultConstructor(),
        ];

        for (let i = 0; i < functions.length; i++) {
            const fn = functions[i]!;
            const cfg = cfgs[i]!;
            lines.push(``, ...this.emitFunnyFunction(fn, cfg));
        }

        // Выбираем точкой входа функцию main, а если её нет — единственную функцию модуля
        const entryFn =
            this.functionSignatures.get("main") ??
            (functions.length === 1 ? functions[0] : undefined);

        if (entryFn) {
            lines.push(``, ...this.emitJavaMainBridge(entryFn));
        }

        return lines.join("\n") + "\n";
    }

    private emitDefaultConstructor(): string[] {
        return [
            `.method public <init>()V`,
            `    .limit stack 1`,
            `    .limit locals 1`,
            `    aload 0`,
            `    invokespecial java/lang/Object/<init>()V`,
            `    return`,
            `.end method`,
        ];
    }

    private emitFunnyFunction(fn: IRFunction, cfg: CFG): string[] {
        this.emittedLabels.clear();

        const slots = new Map<string, SlotInfo>();
        let nextSlot = 0;

        const allocSlot = (key: string, type: VarType): SlotInfo => {
            const existing = slots.get(key);
            if (existing) return existing;
            const info: SlotInfo = { slot: nextSlot++, type };
            slots.set(key, info);
            return info;
        };

        for (const p of fn.params) {
            allocSlot(`var:${p.name}`, p.type);
        }
        for (const r of fn.returns) {
            allocSlot(`var:${r.name}`, r.type);
        }
        for (const l of fn.locals) {
            allocSlot(`var:${l.name}`, l.type);
        }

        for (const block of cfg.blocks) {
            for (const inst of block.instructions) {
                this.registerOperandsInInstruction(inst, allocSlot);
            }
        }

        const descriptor = this.buildMethodDescriptor(fn);
        const lines: string[] = [
            `.method public static ${fn.name}${descriptor}`,
            `    .limit stack 16`,
            `    .limit locals ${Math.max(nextSlot, 1)}`,
        ];

        // Пролог: инициализация возвращаемых и локальных переменных
        for (const v of [...fn.returns, ...fn.locals]) {
            const info = slots.get(`var:${v.name}`)!;
            if (info.type === "int[]") {
                lines.push(`    iconst_0`);
                lines.push(`    newarray int`);
                lines.push(`    invokestatic ImmutableIntArray/of([I)LImmutableIntArray;`);
                lines.push(`    astore ${info.slot}`);
            } else {
                lines.push(`    iconst_0`);
                lines.push(`    istore ${info.slot}`);
            }
        }

        for (const block of cfg.blocks) {
            if (block.label) {
                this.emitLabel(block.label, lines);
            }
            for (const inst of block.instructions) {
                this.emitInstruction(inst, fn, slots, lines);
            }
        }

        lines.push(`.end method`);
        return lines;
    }

    private emitInstruction(
        inst: IRInstruction,
        fn: IRFunction,
        slots: Map<string, SlotInfo>,
        lines: string[]
    ): void {
        switch (inst.kind) {
            case "label":
                this.emitLabel(inst.label.name, lines);
                break;

            case "jump":
                lines.push(`    goto ${inst.target.name}`);
                break;

            case "jump_if_false":
                this.loadOperand(inst.cond, slots, lines);
                lines.push(`    ifeq ${inst.target.name}`);
                break;

            case "assign":
                this.loadOperand(inst.src, slots, lines);
                this.storeOperand(inst.target, slots, lines);
                break;

            case "binary": {
                this.loadOperand(inst.left, slots, lines);
                this.loadOperand(inst.right, slots, lines);

                switch (inst.op) {
                    case "+":
                        lines.push(`    iadd`);
                        break;
                    case "-":
                        lines.push(`    isub`);
                        break;
                    case "*":
                        lines.push(`    imul`);
                        break;
                    case "/":
                        lines.push(`    idiv`);
                        break;
                    case "and":
                        lines.push(`    iand`);
                        break;
                    case "or":
                        lines.push(`    ior`);
                        break;
                    case "==":
                        this.emitComparison("if_icmpeq", lines);
                        break;
                    case "!=":
                        this.emitComparison("if_icmpne", lines);
                        break;
                    case "<":
                        this.emitComparison("if_icmplt", lines);
                        break;
                    case ">=":
                        this.emitComparison("if_icmpge", lines);
                        break;
                    case ">":
                        this.emitComparison("if_icmpgt", lines);
                        break;
                    case "<=":
                        this.emitComparison("if_icmple", lines);
                        break;
                }

                this.storeOperand(inst.target, slots, lines);
                break;
            }

            case "unary": {
                this.loadOperand(inst.operand, slots, lines);
                if (inst.op === "-") {
                    lines.push(`    ineg`);
                } else if (inst.op === "not") {
                    lines.push(`    iconst_1`);
                    lines.push(`    ixor`);
                }
                this.storeOperand(inst.target, slots, lines);
                break;
            }

            case "array_get": {
                this.loadOperand(inst.array, slots, lines);
                this.loadOperand(inst.index, slots, lines);
                lines.push(`    invokevirtual ImmutableIntArray/get(I)I`);
                this.storeOperand(inst.target, slots, lines);
                break;
            }

            case "call": {
                if (inst.name === "length") {
                    this.loadOperand(inst.args[0]!, slots, lines);
                    lines.push(`    invokevirtual ImmutableIntArray/length()I`);
                    if (inst.targets[0]) {
                        this.storeOperand(inst.targets[0], slots, lines);
                    } else {
                        lines.push(`    pop`);
                    }
                    break;
                }

                if (inst.name === "set") {
                    this.loadOperand(inst.args[0]!, slots, lines);
                    this.loadOperand(inst.args[1]!, slots, lines);
                    this.loadOperand(inst.args[2]!, slots, lines);
                    lines.push(`    invokevirtual ImmutableIntArray/with(II)LImmutableIntArray;`);
                    if (inst.targets[0]) {
                        this.storeOperand(inst.targets[0], slots, lines);
                    } else {
                        lines.push(`    pop`);
                    }
                    break;
                }

                const callee = this.functionSignatures.get(inst.name);
                if (!callee) {
                    throw new Error(`Unknown function in Jasmin emitter: ${inst.name}`);
                }

                for (const arg of inst.args) {
                    this.loadOperand(arg, slots, lines);
                }

                const calleeDesc = this.buildMethodDescriptor(callee);
                lines.push(`    invokestatic ${this.className}/${callee.name}${calleeDesc}`);

                if (callee.returns.length === 1) {
                    if (inst.targets[0]) {
                        this.storeOperand(inst.targets[0], slots, lines);
                    } else {
                        lines.push(`    pop`);
                    }
                } else {
                    for (let i = 0; i < inst.targets.length; i++) {
                        const target = inst.targets[i]!;
                        lines.push(`    dup`);
                        this.pushIntConst(i, lines);
                        lines.push(`    iaload`);
                        this.storeOperand(target, slots, lines);
                    }
                    lines.push(`    pop`);
                }
                break;
            }

            case "return": {
                if (fn.returns.length === 1) {
                    this.loadOperand(inst.values[0]!, slots, lines);
                    const retType = fn.returns[0]!.type;
                    lines.push(retType === "int[]" ? `    areturn` : `    ireturn`);
                } else {
                    this.pushIntConst(fn.returns.length, lines);
                    lines.push(`    newarray int`);
                    for (let i = 0; i < inst.values.length; i++) {
                        lines.push(`    dup`);
                        this.pushIntConst(i, lines);
                        this.loadOperand(inst.values[i]!, slots, lines);
                        lines.push(`    iastore`);
                    }
                    lines.push(`    areturn`);
                }
                break;
            }

            case "assert":
            case "assume": {
                if (!this.runtimeAsserts) {
                    break;
                }
                const okLabel = `__${inst.kind}_ok_${this.assertCounter++}`;
                const kindLabel = inst.kind === "assert" ? "Assertion failed" : "Assumption failed";

                this.loadOperand(inst.cond, slots, lines);
                lines.push(`    ifne ${okLabel}`);
                lines.push(`    new java/lang/AssertionError`);
                lines.push(`    dup`);
                lines.push(`    ldc "${kindLabel} in ${fn.name}"`);
                lines.push(`    invokespecial java/lang/AssertionError/<init>(Ljava/lang/Object;)V`);
                lines.push(`    athrow`);
                lines.push(`${okLabel}:`);
                break;
            }
        }
    }

    private emitComparison(ifCmpMnemonic: string, lines: string[]): void {
        const id = this.cmpCounter++;
        const trueLabel = `__cmp_true_${id}`;
        const endLabel = `__cmp_end_${id}`;

        lines.push(`    ${ifCmpMnemonic} ${trueLabel}`);
        lines.push(`    iconst_0`);
        lines.push(`    goto ${endLabel}`);
        lines.push(`${trueLabel}:`);
        lines.push(`    iconst_1`);
        lines.push(`${endLabel}:`);
    }

    private emitJavaMainBridge(mainFn: IRFunction): string[] {
        const funnyMainDesc = this.buildMethodDescriptor(mainFn);
        // Слот 0 — String[] args; слоты 1..3 — рабочие переменные для парсинга массивов и вывода
        const lines: string[] = [
            `.method public static main([Ljava/lang/String;)V`,
            `    .limit stack ${Math.max(6, mainFn.params.length + 4)}`,
            `    .limit locals 4`,
        ];

        // Загружаем аргументы main(...) на стек из args[i]
        for (let i = 0; i < mainFn.params.length; i++) {
            const param = mainFn.params[i]!;
            if (param.type === "int") {
                lines.push(`    aload 0`);
                this.pushIntConst(i, lines);
                lines.push(`    aaload`);
                lines.push(`    invokestatic java/lang/Integer/parseInt(Ljava/lang/String;)I`);
            } else {
                // Парсинг строки вида "1,2,3,4" (или "" для пустого массива) в ImmutableIntArray
                const loopLabel = `__bridge_parse_loop_${i}`;
                const doneLabel = `__bridge_parse_done_${i}`;

                lines.push(`    aload 0`);
                this.pushIntConst(i, lines);
                lines.push(`    aaload`);
                lines.push(`    astore 1`); // String raw

                lines.push(`    iconst_0`);
                lines.push(`    newarray int`);
                lines.push(`    invokestatic ImmutableIntArray/of([I)LImmutableIntArray;`);
                lines.push(`    astore 2`); // ImmutableIntArray acc

                lines.push(`    aload 1`);
                lines.push(`    invokevirtual java/lang/String/trim()Ljava/lang/String;`);
                lines.push(`    invokevirtual java/lang/String/length()I`);
                lines.push(`    ifeq ${doneLabel}`);

                lines.push(`    aload 1`);
                lines.push(`    ldc ","`);
                lines.push(`    invokevirtual java/lang/String/split(Ljava/lang/String;)[Ljava/lang/String;`);
                lines.push(`    astore 1`); // String[] parts

                lines.push(`    iconst_0`);
                lines.push(`    istore 3`); // int idx

                lines.push(`${loopLabel}:`);
                lines.push(`    iload 3`);
                lines.push(`    aload 1`);
                lines.push(`    arraylength`);
                lines.push(`    if_icmpge ${doneLabel}`);

                lines.push(`    aload 2`);
                lines.push(`    iload 3`);
                lines.push(`    aload 1`);
                lines.push(`    iload 3`);
                lines.push(`    aaload`);
                lines.push(`    invokevirtual java/lang/String/trim()Ljava/lang/String;`);
                lines.push(`    invokestatic java/lang/Integer/parseInt(Ljava/lang/String;)I`);
                lines.push(`    invokevirtual ImmutableIntArray/with(II)LImmutableIntArray;`);
                lines.push(`    astore 2`);

                lines.push(`    iinc 3 1`);
                lines.push(`    goto ${loopLabel}`);

                lines.push(`${doneLabel}:`);
                lines.push(`    aload 2`);
            }
        }

        lines.push(`    invokestatic ${this.className}/main${funnyMainDesc}`);

        // Вывод результата
        if (mainFn.returns.length === 1 && mainFn.returns[0]!.type === "int") {
            lines.push(`    astore 1`);
            lines.push(`    getstatic java/lang/System/out Ljava/io/PrintStream;`);
            lines.push(`    iload 1`);
            lines.push(`    invokevirtual java/io/PrintStream/println(I)V`);
        } else if (mainFn.returns.length > 1) {
            lines.push(`    invokestatic java/util/Arrays/toString([I)Ljava/lang/String;`);
            lines.push(`    astore 1`);
            lines.push(`    getstatic java/lang/System/out Ljava/io/PrintStream;`);
            lines.push(`    aload 1`);
            lines.push(`    invokevirtual java/io/PrintStream/println(Ljava/lang/String;)V`);
        } else {
            // Печать элементов ImmutableIntArray в формате [e0, e1, ...]
            lines.push(`    astore 1`); // ImmutableIntArray res
            lines.push(`    getstatic java/lang/System/out Ljava/io/PrintStream;`);
            lines.push(`    ldc "["`);
            lines.push(`    invokevirtual java/io/PrintStream/print(Ljava/lang/String;)V`);

            lines.push(`    iconst_0`);
            lines.push(`    istore 2`); // int idx

            lines.push(`__bridge_print_loop:`);
            lines.push(`    iload 2`);
            lines.push(`    aload 1`);
            lines.push(`    invokevirtual ImmutableIntArray/length()I`);
            lines.push(`    if_icmpge __bridge_print_done`);

            lines.push(`    iload 2`);
            lines.push(`    ifeq __bridge_print_elem`);
            lines.push(`    getstatic java/lang/System/out Ljava/io/PrintStream;`);
            lines.push(`    ldc ", "`);
            lines.push(`    invokevirtual java/io/PrintStream/print(Ljava/lang/String;)V`);

            lines.push(`__bridge_print_elem:`);
            lines.push(`    getstatic java/lang/System/out Ljava/io/PrintStream;`);
            lines.push(`    aload 1`);
            lines.push(`    iload 2`);
            lines.push(`    invokevirtual ImmutableIntArray/get(I)I`);
            lines.push(`    invokevirtual java/io/PrintStream/print(I)V`);

            lines.push(`    iinc 2 1`);
            lines.push(`    goto __bridge_print_loop`);

            lines.push(`__bridge_print_done:`);
            lines.push(`    getstatic java/lang/System/out Ljava/io/PrintStream;`);
            lines.push(`    ldc "]"`);
            lines.push(`    invokevirtual java/io/PrintStream/println(Ljava/lang/String;)V`);
        }

        lines.push(`    return`);
        lines.push(`.end method`);
        return lines;
    }

    private buildMethodDescriptor(fn: IRFunction): string {
        const paramDesc = fn.params
            .map((p) => (p.type === "int[]" ? "LImmutableIntArray;" : "I"))
            .join("");

        let retDesc: string;
        if (fn.returns.length === 1) {
            retDesc = fn.returns[0]!.type === "int[]" ? "LImmutableIntArray;" : "I";
        } else {
            retDesc = "[I";
        }

        return `(${paramDesc})${retDesc}`;
    }

    private loadOperand(
        op: IROperand,
        slots: Map<string, SlotInfo>,
        lines: string[]
    ): void {
        if (op.kind === "const") {
            if (typeof op.value === "boolean") {
                lines.push(op.value ? `    iconst_1` : `    iconst_0`);
            } else {
                this.pushIntConst(op.value, lines);
            }
            return;
        }

        const key = op.kind === "var" ? `var:${op.name}` : `temp:${op.id}`;
        const info = slots.get(key);
        if (!info) {
            throw new Error(`Unallocated slot for operand ${key}`);
        }

        lines.push(info.type === "int[]" ? `    aload ${info.slot}` : `    iload ${info.slot}`);
    }

    private storeOperand(
        op: IRDestOperand,
        slots: Map<string, SlotInfo>,
        lines: string[]
    ): void {
        const key = op.kind === "var" ? `var:${op.name}` : `temp:${op.id}`;
        const info = slots.get(key);
        if (!info) {
            throw new Error(`Unallocated slot for destination ${key}`);
        }

        lines.push(info.type === "int[]" ? `    astore ${info.slot}` : `    istore ${info.slot}`);
    }

    private pushIntConst(value: number, lines: string[]): void {
        const v = value | 0;
        if (v === -1) {
            lines.push(`    iconst_m1`);
        } else if (v >= 0 && v <= 5) {
            lines.push(`    iconst_${v}`);
        } else if (v >= -128 && v <= 127) {
            lines.push(`    bipush ${v}`);
        } else if (v >= -32768 && v <= 32767) {
            lines.push(`    sipush ${v}`);
        } else {
            lines.push(`    ldc ${v}`);
        }
    }

    private emitLabel(name: string, lines: string[]): void {
        if (this.emittedLabels.has(name)) return;
        this.emittedLabels.add(name);
        lines.push(`${name}:`);
    }

    private registerOperandsInInstruction(
        inst: IRInstruction,
        allocSlot: (key: string, type: VarType) => SlotInfo
    ): void {
        const reg = (op: IROperand | IRDestOperand | undefined) => {
            if (!op || op.kind === "const") return;
            const key = op.kind === "var" ? `var:${op.name}` : `temp:${op.id}`;
            allocSlot(key, op.type ?? "int");
        };

        switch (inst.kind) {
            case "assign":
                reg(inst.target);
                reg(inst.src);
                break;
            case "binary":
                reg(inst.target);
                reg(inst.left);
                reg(inst.right);
                break;
            case "unary":
                reg(inst.target);
                reg(inst.operand);
                break;
            case "array_get":
                reg(inst.target);
                reg(inst.array);
                reg(inst.index);
                break;
            case "jump_if_false":
            case "assert":
            case "assume":
                reg(inst.cond);
                break;
            case "call":
                inst.targets.forEach(reg);
                inst.args.forEach(reg);
                break;
            case "return":
                inst.values.forEach(reg);
                break;
        }
    }
}