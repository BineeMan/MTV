import type {
    ModuleNode,
    FunctionDeclNode,
    StatementNode,
    ExpressionNode,
    LogicNode,
    VarType,
    FormulaDeclNode,
} from "../../../parser/src/Ast/AstNodes.js";

import type {
    IRFunction,
    IRInstruction,
    IROperand,
    IRDestOperand,
    IRTempOperand,
    IRLabel,
} from "./IR.ts";

export class IRGenerator {
    private tempCounter = 0;
    private labelCounter = 0;

    private varTypes = new Map<string, VarType>();
    private functionReturnTypes = new Map<string, VarType[]>();

    private formulas = new Map<string, FormulaDeclNode>();
    private formulaEnv: Map<string, IROperand> | null = null;

    public generateModule(module: ModuleNode): IRFunction[] {
        this.functionReturnTypes.clear();
        this.functionReturnTypes.set("length", ["int"]);
        this.functionReturnTypes.set("set", ["int[]"]);

        this.formulas.clear();
        for (const formula of module.formulas) {
            this.formulas.set(formula.name, formula);
        }

        for (const fn of module.functions) {
            this.functionReturnTypes.set(
                fn.name,
                fn.returns.map((r) => r.varType)
            );
        }

        return module.functions.map((fn) => this.generateFunction(fn));
    }

    public generateFunction(func: FunctionDeclNode): IRFunction {
        this.tempCounter = 0;
        this.labelCounter = 0;
        this.varTypes.clear();

        const declaredNames = new Set<string>();
        for (const p of func.params) {
            this.varTypes.set(p.name, p.varType);
            declaredNames.add(p.name);
        }
        for (const r of func.returns) {
            this.varTypes.set(r.name, r.varType);
            declaredNames.add(r.name);
        }
        for (const u of func.uses) {
            const resolvedType: VarType = u.varType ?? (u.inferredType === "int[]" ? "int[]" : "int");
            this.varTypes.set(u.name, resolvedType);
            declaredNames.add(u.name);
        }

        const instructions: IRInstruction[] = [];

        if (func.requires) {
            const cond = this.generateLogic(func.requires, instructions);
            instructions.push({ kind: "assume", cond });
        }

        this.generateStatement(func.body, instructions, func);

        const hasReturnAtEnd =
            instructions.length > 0 &&
            instructions[instructions.length - 1]!.kind === "return";

        if (!hasReturnAtEnd) {
            if (func.ensures) {
                const cond = this.generateLogic(func.ensures, instructions);
                instructions.push({ kind: "assert", cond });
            }

            const returnOps: IROperand[] = func.returns.map((r) => ({
                kind: "var",
                name: r.name,
                type: r.varType,
            }));
            instructions.push({ kind: "return", values: returnOps });
        }

        const paramAndReturnNames = new Set([
            ...func.params.map((p) => p.name),
            ...func.returns.map((r) => r.name),
        ]);

        const locals: { name: string; type: VarType }[] = [];
        for (const [name, type] of this.varTypes) {
            if (!paramAndReturnNames.has(name)) {
                locals.push({ name, type });
            }
        }

        return {
            name: func.name,
            params: func.params.map((p) => ({ name: p.name, type: p.varType })),
            returns: func.returns.map((r) => ({ name: r.name, type: r.varType })),
            locals,
            instructions,
        };
    }

    // --- Statement Generation ---

    private generateStatement(
        stmt: StatementNode,
        instructions: IRInstruction[],
        currentFunc?: FunctionDeclNode
    ): void {
        switch (stmt.type) {
            case "BlockStmt":
                for (const s of stmt.statements) {
                    this.generateStatement(s, instructions, currentFunc);
                }
                break;

            case "AssignmentStmt": {
                if (stmt.value.type === "FunctionCall" && stmt.targets.length > 1) {
                    const args = stmt.value.args.map((arg) =>
                        this.generateExpr(arg, instructions)
                    );
                    const retTypes = this.functionReturnTypes.get(stmt.value.name) ?? [];
                    const targets: IRDestOperand[] = stmt.targets.map((name, idx) => {
                        const t = this.varTypes.get(name) ?? retTypes[idx] ?? "int";
                        this.varTypes.set(name, t);
                        return { kind: "var", name, type: t };
                    });
                    instructions.push({
                        kind: "call",
                        targets,
                        name: stmt.value.name,
                        args,
                    });
                } else {
                    const valueOp = this.generateExpr(stmt.value, instructions);
                    const targetName = stmt.targets[0]!;
                    const inferred: VarType =
                        this.varTypes.get(targetName) ??
                        (stmt.value.inferredType === "int[]" ? "int[]" : "int");
                    this.varTypes.set(targetName, inferred);

                    const target: IRDestOperand = {
                        kind: "var",
                        name: targetName,
                        type: inferred,
                    };
                    instructions.push({ kind: "assign", target, src: valueOp });
                }
                break;
            }

            case "IfStmt": {
                const elseLabel = this.createLabel("if_else");
                const endLabel = this.createLabel("if_end");

                const condOp = this.generateLogic(stmt.condition, instructions);

                // Перейти на else (или end), если условие ложно
                instructions.push({
                    kind: "jump_if_false",
                    cond: condOp,
                    target: stmt.elseBranch ? elseLabel : endLabel,
                });

                // Then branch
                this.generateStatement(stmt.thenBranch, instructions, currentFunc);

                if (stmt.elseBranch) {
                    instructions.push({ kind: "jump", target: endLabel });
                    instructions.push({ kind: "label", label: elseLabel });
                    this.generateStatement(stmt.elseBranch, instructions, currentFunc);
                }

                instructions.push({ kind: "label", label: endLabel });
                break;
            }

            case "WhileStmt": {
                const condLabel = this.createLabel("while_cond");
                const endLabel = this.createLabel("while_end");

                instructions.push({ kind: "label", label: condLabel });

                // Генерация проверки инварианта в начале каждой итерации
                if (stmt.invariant) {
                    const invCond = this.generateLogic(stmt.invariant, instructions);
                    instructions.push({ kind: "assert", cond: invCond });
                }

                const condOp = this.generateLogic(stmt.condition, instructions);
                instructions.push({
                    kind: "jump_if_false",
                    cond: condOp,
                    target: endLabel,
                });

                // Loop body
                this.generateStatement(stmt.body, instructions, currentFunc);
                instructions.push({ kind: "jump", target: condLabel });

                instructions.push({ kind: "label", label: endLabel });
                break;
            }

            case "AssertStmt": {
                const cond = this.generateLogic(stmt.predicate, instructions);
                instructions.push({ kind: "assert", cond });
                break;
            }

            case "AssumeStmt": {
                const cond = this.generateLogic(stmt.predicate, instructions);
                instructions.push({ kind: "assume", cond });
                break;
            }
        }
    }

    // --- Expression Generation ---

    private generateExpr(
        expr: ExpressionNode,
        instructions: IRInstruction[]
    ): IROperand {
        switch (expr.type) {
            case "Number":
                return { kind: "const", value: expr.value };

            case "VarRef":
                if (this.formulaEnv?.has(expr.name)) {
                    return this.formulaEnv.get(expr.name)!;
                }
                return {
                    kind: "var",
                    name: expr.name,
                    type: this.varTypes.get(expr.name) ?? (expr.inferredType === "int[]" ? "int[]" : "int"),
                };
            case "BinaryExpr": {
                const left = this.generateExpr(expr.left, instructions);
                const right = this.generateExpr(expr.right, instructions);
                const target = this.createTemp("int");
                instructions.push({
                    kind: "binary",
                    op: expr.operator,
                    target,
                    left,
                    right,
                });
                return target;
            }

            case "UnaryExpr": {
                const operand = this.generateExpr(expr.operand, instructions);
                const target = this.createTemp("int");
                instructions.push({
                    kind: "unary",
                    op: expr.operator,
                    target,
                    operand,
                });
                return target;
            }

            case "ArrayAccess": {
                const array = this.generateExpr(expr.array, instructions);
                const index = this.generateExpr(expr.index, instructions);
                const target = this.createTemp("int");
                instructions.push({
                    kind: "array_get",
                    target,
                    array,
                    index,
                });
                return target;
            }

            case "FunctionCall": {
                const args = expr.args.map((a) => this.generateExpr(a, instructions));
                const retType =
                    expr.inferredType === "int[]"
                        ? "int[]"
                        : (this.functionReturnTypes.get(expr.name)?.[0] ?? "int");
                const target = this.createTemp(retType);
                instructions.push({
                    kind: "call",
                    targets: [target],
                    name: expr.name,
                    args,
                });
                return target;
            }
        }
    }

    // --- Logic Predicate Generation ---

    private generateLogic(
        logic: LogicNode,
        instructions: IRInstruction[]
    ): IROperand {
        switch (logic.type) {
            case "BooleanLiteral":
                return { kind: "const", value: logic.value };

            case "Comparison": {
                const left = this.generateExpr(logic.left, instructions);
                const right = this.generateExpr(logic.right, instructions);
                const target = this.createTemp();
                instructions.push({
                    kind: "binary",
                    op: logic.operator,
                    target,
                    left,
                    right,
                });
                return target;
            }

            case "BinaryLogic": {
                // Обессахаривание импликации: A -> B <=> (not A) or B
                if (logic.operator === "->") {
                    const notLeft = this.createTemp();
                    const leftOp = this.generateLogic(logic.left, instructions);
                    instructions.push({
                        kind: "unary",
                        op: "not",
                        target: notLeft,
                        operand: leftOp,
                    });

                    const rightOp = this.generateLogic(logic.right, instructions);
                    const target = this.createTemp();
                    instructions.push({
                        kind: "binary",
                        op: "or",
                        target,
                        left: notLeft,
                        right: rightOp,
                    });
                    return target;
                }

                const left = this.generateLogic(logic.left, instructions);
                const right = this.generateLogic(logic.right, instructions);
                const target = this.createTemp();
                instructions.push({
                    kind: "binary",
                    op: logic.operator,
                    target,
                    left,
                    right,
                });
                return target;
            }

            case "UnaryLogic": {
                const operand = this.generateLogic(logic.operand, instructions);
                const target = this.createTemp();
                instructions.push({
                    kind: "unary",
                    op: logic.operator,
                    target,
                    operand,
                });
                return target;
            }

            case "FormulaRef": {
                const formula = this.formulas.get(logic.name);
                if (!formula) {
                    const args = logic.args.map((a) => this.generateExpr(a, instructions));
                    const target = this.createTemp();
                    instructions.push({
                        kind: "call",
                        targets: [target],
                        name: logic.name,
                        args,
                    });
                    return target;
                }

                const evaluatedArgs = logic.args.map((a) => this.generateExpr(a, instructions));
                const prevEnv = this.formulaEnv;
                const nextEnv = new Map<string, IROperand>(prevEnv ?? []);

                for (let i = 0; i < formula.params.length; i++) {
                    nextEnv.set(formula.params[i]!.name, evaluatedArgs[i]!);
                }

                this.formulaEnv = nextEnv;
                try {
                    return this.generateLogic(formula.body, instructions);
                } finally {
                    this.formulaEnv = prevEnv;
                }
            }

            case "Quantifier":
                // Кванторы используются при верификации, в исполняемом IR создается заглушка/флаг
                return { kind: "const", value: true };
        }
    }

    // --- Helpers ---

    private createTemp(type?: VarType): IRTempOperand {
        if (type === undefined) {
            return { kind: "temp", id: this.tempCounter++ };
        } else {
            return { kind: "temp", id: this.tempCounter++, type };
        }
    }

    private createLabel(prefix: string): IRLabel {
        return { name: `${prefix}_${this.labelCounter++}` };
    }
}