import dagre from "@dagrejs/dagre";
import type { DependencyEdge } from "@/engine/dependencies/types";
import { hierarchyPositions } from "./structureModel";

export type GraphLayout = "horizontal" | "vertical" | "compact" | "circular";
export interface GraphPosition {
  path: string;
  x: number;
  y: number;
}

/** Scale physical positions only; the viewport and node dimensions stay unchanged. */
export function spreadPositions(positions: GraphPosition[], spacing: number): GraphPosition[] {
  const factor = Math.min(200, Math.max(85, spacing)) / 100;
  return positions.map((position) => ({
    ...position,
    x: position.x * factor,
    y: position.y * factor,
  }));
}

/** Bounded concentric rings, with shared dependencies (or the root) nearest the centre. */
function circularPositions(
  paths: string[],
  edges: DependencyEdge[],
  hierarchy: boolean,
): GraphPosition[] {
  const incoming = new Map<string, number>();
  for (const edge of edges) incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
  const ordered = hierarchy
    ? [...paths]
    : [...paths].sort(
        (a, b) => (incoming.get(b) ?? 0) - (incoming.get(a) ?? 0) || a.localeCompare(b),
      );
  const positions: GraphPosition[] = [];
  if (!ordered.length) return positions;
  positions.push({ path: ordered[0]!, x: -110, y: -27 });
  let index = 1;
  for (let ring = 1; index < ordered.length; ring++) {
    const radius = ring * 330;
    const count = Math.min(ordered.length - index, Math.floor((2 * Math.PI * radius) / 330));
    for (let slot = 0; slot < count; slot++) {
      const angle = (slot * 2 * Math.PI) / count - Math.PI / 2;
      positions.push({
        path: ordered[index++]!,
        x: Math.cos(angle) * radius - 110,
        y: Math.sin(angle) * radius - 27,
      });
    }
  }
  return positions;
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
  if (layout === "circular") return circularPositions(paths, edges, hierarchy);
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
