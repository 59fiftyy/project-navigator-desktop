import { expect, it } from "vitest";
import { layoutGraph, type GraphLayout } from "./graphLayout";

for (const hierarchy of [false, true]) {
  for (const layout of ["horizontal", "vertical", "compact"] as GraphLayout[]) {
    it(`retains every node without overlap in ${hierarchy ? "structure" : "dependency"} ${layout} layout`, () => {
      const paths = ["root", ...Array.from({ length: 80 }, (_, i) => `file-${i}`)];
      const edges = paths.slice(1).map((target) => ({ source: "root", target }));
      const positions = layoutGraph(paths, edges, layout, hierarchy);
      expect(positions.map((node) => node.path).sort()).toEqual([...paths].sort());
      for (let i = 0; i < positions.length; i++) {
        const position = positions[i];
        if (!position) throw new Error("Missing graph position");
        expect(Number.isFinite(position.x + position.y)).toBe(true);
        for (const other of positions.slice(i + 1)) {
          expect(
            Math.abs(position.x - other.x) >= 220 || Math.abs(position.y - other.y) >= 54,
          ).toBe(true);
        }
      }
      if (layout === "horizontal") {
        const width = Math.max(...positions.map((node) => node.x)) + 220;
        const height =
          Math.max(...positions.map((node) => node.y)) -
          Math.min(...positions.map((node) => node.y)) +
          54;
        expect(width).toBeGreaterThan(height);
      }
    });
  }
}

it("keeps disconnected and cyclic dependency nodes in every layout", () => {
  const paths = ["a", "b", "isolated"];
  const edges = [
    { source: "a", target: "b" },
    { source: "b", target: "a" },
  ];
  for (const layout of ["horizontal", "vertical", "compact"] as GraphLayout[]) {
    expect(layoutGraph(paths, edges, layout).map((node) => node.path)).toHaveLength(3);
  }
});
