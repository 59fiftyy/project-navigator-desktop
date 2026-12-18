import type { DependencyEdge } from "@/engine/dependencies/types";
import { layoutGraph, type GraphLayout } from "./graphLayout";

self.onmessage = (
  event: MessageEvent<{
    paths: string[];
    edges: DependencyEdge[];
    hierarchy?: boolean;
    layout?: GraphLayout;
  }>,
) => {
  try {
    self.postMessage({
      positions: layoutGraph(
        event.data.paths,
        event.data.edges,
        event.data.layout ?? "horizontal",
        event.data.hierarchy,
      ),
    });
  } catch {
    self.postMessage({ error: "Could not arrange dependency graph." });
  }
};
