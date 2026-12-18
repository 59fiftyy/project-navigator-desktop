import dagre from "@dagrejs/dagre";
import type { DependencyEdge } from "@/engine/dependencies/types";
import { hierarchyPositions } from "./structureModel";

export type GraphLayout = "horizontal" | "vertical" | "compact";
export interface GraphPosition {
  path: string;
  x: number;
  y: number;
}

/** Wrap large ranks across columns, keeping each subsequent rank to the right.
 * This avoids a thousand siblings becoming a thousand-row vertical strip. */
function broadenRanks(positions: GraphPosition[]): GraphPosition[] {
  const ranks = new Map<number, GraphPosition[]>();
  for (const position of positions) {
    const rank = Math.round(position.x);
    const group = ranks.get(rank) ?? [];
    group.push(position);
    ranks.set(rank, group);
  }
  const result: GraphPosition[] = [];
  let left = 0;
  for (const [, group] of [...ranks].sort(([a], [b]) => a - b)) {
    group.sort((a, b) => a.y - b.y || a.path.localeCompare(b.path));
    const rows = Math.max(1, Math.ceil(Math.sqrt(group.length / 2)));
    const columns = Math.ceil(group.length / rows);
    group.forEach((node, index) =>
      result.push({
        path: node.path,
        x: left + Math.floor(index / rows) * 270,
        y: (index % rows) * 90 - ((Math.min(rows, group.length) - 1) * 90) / 2,
      }),
    );
    left += columns * 270 + 100;
  }
  return result;
}

/** All layouts retain all nodes and run in the layout worker, not on selection. */
export function layoutGraph(
  paths: string[],
  edges: DependencyEdge[],
  layout: GraphLayout,
  hierarchy = false,
): GraphPosition[] {
  if (layout === "compact") {
    const columns = Math.max(1, Math.ceil(Math.sqrt(paths.length / 2)));
    return paths.map((path, index) => ({
      path,
      x: (index % columns) * 260,
      y: Math.floor(index / columns) * 90,
    }));
  }
  if (hierarchy) {
    const positions = hierarchyPositions(paths, edges);
    return layout === "horizontal"
      ? broadenRanks(positions)
      : positions.map(({ path, x, y }) => ({ path, x: y * 3, y: x / 2 }));
  }
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: layout === "horizontal" ? "LR" : "TB", nodesep: 40, ranksep: 100 });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const path of paths) graph.setNode(path, { width: 220, height: 54 });
  for (const edge of edges) graph.setEdge(edge.source, edge.target);
  dagre.layout(graph);
  const positions = paths.map((path) => {
    const node = graph.node(path);
    return { path, x: node.x - 110, y: node.y - 27 };
  });
  return layout === "horizontal" ? broadenRanks(positions) : positions;
}
