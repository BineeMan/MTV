

import type {
    ModuleNode,
    FunctionDeclNode,
    StatementNode,
    ExpressionNode,
    LogicNode,
    VarType,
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

    public generateModule(module: ModuleNode): IRFunction[] {
        return module.functions.map((fn) => this.generateFunction(fn));
    }

    public generateFunction(func: FunctionDeclNode): IRFunction {
        this.tempCounter = 0;
        this.labelCounter = 0;

        const instructions: IRInstruction[] = [];

        // 1. Предусловия (requires -> assume)
        if (func.requires) {
            const cond = this.generateLogic(func.requires, instructions);
            instructions.push({ kind: "assume", cond });
        }

        // 2. Тело функции
        this.generateStatement(func.body, instructions, func);

        // 3. Постусловия (ensures -> assert перед каждым возвратным значением)
        // Если функция дошла до конца без явного return (или в конце блока)
        const hasReturnAtEnd =
            instructions.length > 0 &&
            instructions[instructions.length - 1]!.kind === "return";

        if (!hasReturnAtEnd) {
            if (func.ensures) {
                const cond = this.generateLogic(func.ensures, instructions);
                instructions.push({ kind: "assert", cond });
            }

            // Автоматический возврат результатов (если они есть)
            const returnOps: IROperand[] = func.returns.map((r) => ({
                kind: "var",
                name: r.name,
                type: r.varType,
            }));
            instructions.push({ kind: "return", values: returnOps });
        }

        return {
            name: func.name,
            params: func.params.map((p) => ({ name: p.name, type: p.varType })),
            returns: func.returns.map((r) => ({ name: r.name, type: r.varType })),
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
                // Вызов функции с множественным возвратом: x, y = fn(...)
                if (stmt.value.type === "FunctionCall" && stmt.targets.length > 1) {
                    const args = stmt.value.args.map((arg) =>
                        this.generateExpr(arg, instructions)
                    );
                    const targets: IRDestOperand[] = stmt.targets.map((name) => ({
                        kind: "var",
                        name,
                    }));
                    instructions.push({
                        kind: "call",
                        targets,
                        name: stmt.value.name,
                        args,
                    });
                } else {
                    // Обычное присваивание одного значения: target = expr
                    const valueOp = this.generateExpr(stmt.value, instructions);
                    const target: IRDestOperand = {
                        kind: "var",
                        name: stmt.targets[0]!,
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
                return {
                    kind: "var",
                    name: expr.name,
                    type: expr.inferredType === "int[]" ? "int[]" : "int",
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
                const target = this.createTemp(
                    expr.inferredType === "int[]" ? "int[]" : "int"
                );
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

            case "Quantifier":
                // Кванторы используются при верификации, в исполняемом IR создается заглушка/флаг
                return { kind: "const", value: true };
        }
    }

    // --- Helpers ---

    private createTemp(type?: VarType): IRTempOperand {
        if (type === undefined) {
            return { kind: "temp", id: this.tempCounter++};
        } else {
            return { kind: "temp", id: this.tempCounter++, type };
        }
    }

    private createLabel(prefix: string): IRLabel {
        return { name: `${prefix}_${this.labelCounter++}` };
    }
}