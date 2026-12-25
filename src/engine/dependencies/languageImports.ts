/** Conservative static adapters. Never execute analyzed project code. */
export const EXTRA_SOURCE = /\.(?:py|css|scss)$/i;
export type LocalImport = { specifier: string; candidates: string[]; required: boolean };
const parent = (path: string) => path.slice(0, path.lastIndexOf("/"));
const normalize = (path: string) => {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, "/").split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return `${path.startsWith("/") ? "/" : ""}${parts.join("/")}`;
};

/** Mask comments/strings while retaining line boundaries (including triple-quoted Python). */
function pythonCode(text: string): string {
  return text.replace(
    /#[^\n]*|(?:[rubf]{0,2})(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')/gi,
    (match) => match.replace(/[^\n]/g, " "),
  );
}

export function localImports(
  path: string,
  text: string,
  root: string,
): { imports: LocalImport[]; dynamic: boolean } {
  const imports: LocalImport[] = [];
  if (/\.py$/i.test(path)) {
    const code = pythonCode(text).replace(/\\\r?\n/g, " ");
    // Parenthesized import lists can span lines.
    const statements = code
      .replace(/\([^()]*\)/g, (value) => value.replace(/\n/g, " "))
      .split(/[\n;]/);
    const pythonCandidates = (name: string): string[] => {
      const dots = /^\.+/.exec(name)?.[0].length ?? 0;
      let base = parent(path);
      for (let i = 1; i < dots; i++) base = parent(base);
      const tail = name.slice(dots).replace(/\./g, "/");
      const bases = dots ? [base] : [root, `${root}/src`];
      return bases.flatMap((dir) => {
        const full = normalize(`${dir}/${tail}`);
        return [`${full}.py`, `${full}/__init__.py`];
      });
    };
    const add = (name: string, required = name.startsWith(".")) =>
      imports.push({
        specifier: name,
        candidates: pythonCandidates(name),
        required,
      });
    for (const statement of statements) {
      const from = /^\s*from\s+([.\w]+)\s+import\s+(.+)$/.exec(statement);
      if (from) {
        const base = from[1] ?? "";
        if (!/^\.+$/.test(base)) add(base);
        for (const item of (from[2] ?? "").replace(/[()]/g, "").split(",")) {
          const name = /^\s*(\w+)/.exec(item)?.[1];
          if (name) add(`${base}${base.endsWith(".") ? "" : "."}${name}`, /^\.+$/.test(base));
        }
      } else {
        const direct = /^\s*import\s+(.+)$/.exec(statement);
        for (const item of direct?.[1]?.split(",") ?? []) {
          const name = /^\s*([\w.]+)/.exec(item)?.[1];
          if (name) add(name);
        }
      }
    }
    return { imports, dynamic: /\b(?:__import__|import_module)\s*\(/.test(code) };
  }
  // Only statement-position stylesheet directives, never strings or comments.
  const stylesheet = /\.scss$/i.test(path)
    ? text.replace(/(^|[;\n{}])([ \t]*)\/\/[^\n]*/g, "$1$2")
    : text;
  const tokens =
    stylesheet.match(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[;{}]|[^"'{};/]+|./g) ??
    [];
  let statement = "";
  const directives: string[] = [];
  for (const token of tokens) {
    if (token.startsWith("/*")) continue;
    if (/^[;{}]$/.test(token)) {
      directives.push(statement);
      statement = "";
    } else statement += token;
  }
  directives.push(statement);
  let dynamic = false;
  for (const directive of directives) {
    if (!/^\s*@(import|use|forward)\b/.test(directive)) continue;
    const matches = [...directive.matchAll(/["']([^"']+)["']|url\(\s*([^\s)"']+)\s*\)/g)];
    if (!matches.length && /#\{|\$/.test(directive)) dynamic = true;
    // use/forward have exactly one module; quoted configuration values are not imports.
    const references = /^\s*@(?:use|forward)\b/.test(directive) ? matches.slice(0, 1) : matches;
    for (const match of references) {
      const name = match[1] ?? match[2] ?? "";
      if (/#\{|\$/.test(name)) {
        dynamic = true;
        continue;
      }
      if (/^(?:[a-z][\w+.-]*:|\/\/|~)/i.test(name)) continue;
      const base = normalize(`${parent(path)}/${name}`);
      const dir = parent(base);
      const file = base.slice(base.lastIndexOf("/") + 1);
      imports.push({
        specifier: name,
        required: true,
        candidates: [
          base,
          `${base}.scss`,
          `${base}.css`,
          `${dir}/_${file}`,
          `${dir}/_${file}.scss`,
          `${base}/_index.scss`,
          `${base}/index.scss`,
        ],
      });
    }
  }
  return { imports, dynamic };
}
