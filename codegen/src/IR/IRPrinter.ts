import type { IRFunction, IRInstruction, IROperand } from "./IR.js";

export class IRPrinter {
  public static printFunction(fn: IRFunction): string {
    const lines: string[] = [];
    const paramsStr = fn.params.map((p) => `${p.name}: ${p.type}`).join(", ");
    const returnsStr = fn.returns.map((r) => `${r.name}: ${r.type}`).join(", ");

    lines.push(`func ${fn.name}(${paramsStr}) returns (${returnsStr}) {`);

    for (const inst of fn.instructions) {
      lines.push(`  ${this.printInstruction(inst)}`);
    }

    lines.push("}");
    return lines.join("\n");
  }

  public static printInstruction(inst: IRInstruction): string {
    switch (inst.kind) {
      case "label":
        return `${inst.label.name}:`;
      case "assign":
        return `${this.printOp(inst.target)} = ${this.printOp(inst.src)}`;
      case "binary":
        return `${this.printOp(inst.target)} = ${this.printOp(inst.left)} ${inst.op} ${this.printOp(inst.right)}`;
      case "unary":
        return `${this.printOp(inst.target)} = ${inst.op} ${this.printOp(inst.operand)}`;
      case "array_get":
        return `${this.printOp(inst.target)} = ${this.printOp(inst.array)}[${this.printOp(inst.index)}]`;
      case "jump":
        return `jump ${inst.target.name}`;
      case "jump_if_false":
        return `jump_if_false ${this.printOp(inst.cond)}, ${inst.target.name}`;
      case "call": {
        const targets = inst.targets.map((t) => this.printOp(t)).join(", ");
        const args = inst.args.map((a) => this.printOp(a)).join(", ");
        return targets ? `${targets} = call ${inst.name}(${args})` : `call ${inst.name}(${args})`;
      }
      case "return":
        return `return [${inst.values.map((v) => this.printOp(v)).join(", ")}]`;
      case "assert":
        return `assert ${this.printOp(inst.cond)}`;
      case "assume":
        return `assume ${this.printOp(inst.cond)}`;
    }
  }

  private static printOp(op: IROperand): string {
    switch (op.kind) {
      case "const":
        return String(op.value);
      case "var":
        return op.name;
      case "temp":
        return `t${op.id}`;
    }
  }
}