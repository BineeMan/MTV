import { IRPrinter } from "../IR/IRPrinter.js";
import type { CFG } from "./CFG.ts";


export class CFGPrinter {
  public static toDOT(cfg: CFG): string {
    const lines: string[] = [];
    lines.push(`digraph "${cfg.functionName}" {`);
    // Используем shape=box вместо shape=record
    lines.push('  node [shape=box, fontname="Courier"];');

    for (const block of cfg.blocks) {
      const labelHeader = block.label ? `[${block.label}]\\n` : "";
      
      // Экранируем только кавычки и обратные слэши
      const instLines = block.instructions
        .map((inst) =>
          IRPrinter.printInstruction(inst)
            .replace(/\\/g, "\\\\")
            .replace(/"/g, '\\"')
        )
        .join("\\l");

      // Формируем метку блока (\l в конце каждой строки выравнивает текст по левому краю)
      const boxLabel = `${block.id}: ${labelHeader}\\l${instLines}\\l`;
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