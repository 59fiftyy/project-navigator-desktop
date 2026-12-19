import { expect, it } from "vitest";
import { layoutGraph, spreadPositions, type GraphLayout } from "./graphLayout";

for (const hierarchy of [false, true]) {
  for (const layout of ["horizontal", "vertical", "compact", "circular"] as GraphLayout[]) {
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
  for (const layout of ["horizontal", "vertical", "compact", "circular"] as GraphLayout[]) {
    expect(layoutGraph(paths, edges, layout).map((node) => node.path)).toHaveLength(3);
  }
});

it("circular dependencies place the most imported file in the centre", () => {
  const positions = layoutGraph(
    ["a", "shared", "b"],
    [
      { source: "a", target: "shared" },
      { source: "b", target: "shared" },
    ],
    "circular",
  );
  expect(positions[0]).toEqual({ path: "shared", x: -110, y: -27 });
});

it("circular structure keeps its root at the centre and handles empty graphs", () => {
  expect(
    layoutGraph(["root", "a"], [{ source: "root", target: "a" }], "circular", true)[0],
  ).toEqual({ path: "root", x: -110, y: -27 });
  expect(layoutGraph([], [], "circular")).toEqual([]);
});

it("spacing contracts and expands physical positions without changing inventory or source positions", () => {
  const original = [
    { path: "a", x: 100, y: -100 },
    { path: "b", x: 400, y: 200 },
  ];
  expect(spreadPositions(original, 85)).toEqual([
    { path: "a", x: 85, y: -85 },
    { path: "b", x: 340, y: 170 },
  ]);
  expect(spreadPositions(original, 200)).toEqual([
    { path: "a", x: 200, y: -200 },
    { path: "b", x: 800, y: 400 },
  ]);
  expect(spreadPositions(original, 100)).toEqual(original);
  expect(original[0]?.x).toBe(100);
});
