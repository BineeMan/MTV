import type { AllocationResult } from "./RegisterAllocator.ts";

export class InterferencePrinter {
  public static toDOT(result: AllocationResult): string {
    const lines: string[] = [];
    lines.push('graph "InterferenceGraph" {');
    lines.push('  node [shape=circle];');

    const printedEdges = new Set<string>();

    for (const [node, color] of result.coloring) {
      lines.push(`  "${node}" [label="${node}\\n(color ${color})"];`);
    }

    for (const [u, neighbors] of result.graph) {
      for (const v of neighbors) {
        const edgeKey = u < v ? `${u}--${v}` : `${v}--${u}`;
        if (!printedEdges.has(edgeKey)) {
          printedEdges.add(edgeKey);
          lines.push(`  "${u}" -- "${v}";`);
        }
      }
    }

    lines.push("}");
    return lines.join("\n");
  }
}