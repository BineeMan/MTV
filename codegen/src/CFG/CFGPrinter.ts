import { IRPrinter } from "../IR/IRPrinter.js";
import type { CFG, BasicBlock } from "./CFG.ts";


export class CFGPrinter {
    public static toDOT(cfg: CFG): string {
        const lines: string[] = [];
        lines.push(`digraph "${cfg.functionName}" {`);
        lines.push('  node [shape=record, fontname="Courier"];');

        for (const block of cfg.blocks) {
            const labelHeader = block.label ? `[${block.label}]\\n` : "";
            const instLines = block.instructions
                .map((inst) => IRPrinter.printInstruction(inst).replace(/"/g, '\\"'))
                .join("\\l");

            const boxLabel = `${block.id}: ${labelHeader}${instLines}\\l`;
            lines.push(`  ${block.id} [label="${boxLabel}"];`);
        }

        lines.push("");

        for (const block of cfg.blocks) {
            for (const succ of block.successors) {
                lines.push(`  ${block.id} -> ${succ.id};`);
            }
        }

        lines.push("}");
        return lines.join("\n");
    }
}