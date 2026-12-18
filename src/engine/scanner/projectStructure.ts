export interface ProjectNode {
  name: string;
  path: string;
  type: "file" | "directory";
  children: ProjectNode[];
}

export function buildProjectStructure(rootPath: string, files: string[]): ProjectNode {
  // Native Windows folder selection uses backslashes; scanned files use slashes.
  const normalizedRoot = rootPath.replace(/\\/g, "/").replace(/\/+$/, "");
  const prefix = `${normalizedRoot}/`;
  const root: ProjectNode = {
    name: normalizedRoot.split("/").filter(Boolean).pop() ?? "Project",
    path: normalizedRoot || "/",
    type: "directory",
    children: [],
  };

  for (const filePath of files) {
    const normalizedFile = filePath.replace(/\\/g, "/");
    if (!normalizedFile.startsWith(prefix)) {
      continue;
    }

    const relativePath = normalizedFile.slice(prefix.length);

    if (!relativePath) {
      continue;
    }

    const parts = relativePath.split("/");
    let currentNode = root;
    let currentPath = normalizedRoot;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];

      if (!part) {
        continue;
      }

      const isFile = i === parts.length - 1;

      currentPath = `${currentPath}/${part}`;

      let child = currentNode.children.find((node) => node.name === part);

      if (!child) {
        child = {
          name: part,
          path: currentPath,
          type: isFile ? "file" : "directory",
          children: [],
        };

        currentNode.children.push(child);
      }

      currentNode = child;
    }
  }

  return root;
}
