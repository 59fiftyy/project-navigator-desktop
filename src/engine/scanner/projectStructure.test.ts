import { expect, it } from "vitest";
import { buildProjectStructure } from "./projectStructure";
import { scanProject } from "./scanner";
import type { ProjectFileSystem } from "@/platform/projectFileSystem";

it("opens every Windows folder when picker and scan use different separators", () => {
  const tree = buildProjectStructure("C:\\work\\demo\\", [
    "C:/work/demo/src/main.ts",
    "C:/work/demo/docs/notes.md",
    "C:\\work\\demo\\assets\\logo.png",
  ]);
  expect(tree.name).toBe("demo");
  expect(tree.children.map((node) => node.name)).toEqual(["src", "docs", "assets"]);
  expect(tree.children[0]?.children[0]?.path).toBe("C:/work/demo/src/main.ts");
});

it("excludes similarly prefixed siblings but retains files from a root directory", () => {
  expect(
    buildProjectStructure("/p/", ["/p/src/a.ts", "/project/b.ts"]).children.map(
      (node) => node.name,
    ),
  ).toEqual(["src"]);
  expect(buildProjectStructure("/", ["/a.ts"]).children[0]?.path).toBe("/a.ts");
});

it("uses consistent normalized paths throughout the scanned project", async () => {
  const fs = {
    scanDirectory: async () => ["C:\\work\\demo\\src\\a.ts"],
  } as unknown as ProjectFileSystem;
  const project = await scanProject("C:\\work\\demo\\", fs);
  expect(project.path).toBe("C:/work/demo");
  expect(project.files[0]?.name).toBe("a.ts");
  expect(project.files[0]?.path).toBe("C:/work/demo/src/a.ts");
  expect(project.structure.children[0]?.children[0]?.path).toBe("C:/work/demo/src/a.ts");
});
