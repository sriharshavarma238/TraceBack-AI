import { ESLint } from "eslint";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve, relative } from "node:path";
import ts from "typescript";

const root = resolve(process.argv[2] ?? ".");
const eslint = new ESLint({
  cwd: root,
  overrideConfig: { rules: { complexity: ["warn", 0] } },
});
const files = ["server", "web"].flatMap((directory) =>
  readdirSync(resolve(root, directory), { recursive: true })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => resolve(root, directory, name)),
);
const results = await eslint.lintFiles(files);
const runs = new Map();
const runtimeImports = new Map();
let assertions = 0;
const sizes = files
  .map((file) => {
    const source = readFileSync(file, "utf8");
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
    const imports = [];
    runtimeImports.set(file, imports);
    function inspect(node) {
      if (
        (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) &&
        node.type.getText(tree) !== "const"
      )
        assertions++;
      if (ts.isNonNullExpression(node)) assertions++;
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier) &&
        !(ts.isImportDeclaration(node)
          ? node.importClause?.isTypeOnly
          : node.isTypeOnly)
      ) {
        const specifier = node.moduleSpecifier.text;
        if (specifier.startsWith(".")) {
          const path = resolve(dirname(file), specifier).replace(/\.js$/, "");
          const target = files.find(
            (item) => item === path + ".ts" || item === path + ".tsx",
          );
          if (target) imports.push(target);
        }
      }
      ts.forEachChild(node, inspect);
    }
    inspect(tree);
    const lines = source.split(/\r?\n/);
    const normalized = lines
      .map((line) => line.trim().replace(/\s+/g, " "))
      .filter((line) => /[a-z0-9]{3}/i.test(line));
    for (let index = 0; index <= normalized.length - 6; index++) {
      const block = normalized.slice(index, index + 6).join("\n");
      runs.set(block, (runs.get(block) ?? 0) + 1);
    }
    return {
      file: relative(root, file),
      lines: lines.length - Number(lines.at(-1) === ""),
    };
  })
  .sort((a, b) => b.lines - a.lines);
const visited = new Set();
const active = new Set();
const cycleBackEdges = [];
function visit(file) {
  if (visited.has(file)) return;
  visited.add(file);
  active.add(file);
  for (const target of runtimeImports.get(file)) {
    if (active.has(target))
      cycleBackEdges.push([relative(root, file), relative(root, target)]);
    else visit(target);
  }
  active.delete(file);
}
files.forEach(visit);
const complexity = results
  .flatMap((result) =>
    result.messages.flatMap((message) => {
      const value =
        message.ruleId === "complexity" &&
        /complexity of (\d+)/.exec(message.message);
      return value
        ? [
            {
              file: relative(root, result.filePath),
              line: message.line,
              complexity: Number(value[1]),
            },
          ]
        : [];
    }),
  )
  .sort((a, b) => b.complexity - a.complexity);
console.log(
  JSON.stringify(
    {
      files: files.length,
      assertions,
      cycleBackEdges,
      modulesOver400: sizes.filter((item) => item.lines > 400).length,
      largest: sizes.slice(0, 4),
      functionsOver15: complexity.filter((item) => item.complexity > 15).length,
      maxComplexity: complexity.slice(0, 5),
      duplicateSixLineWindows: [...runs.values()].reduce(
        (count, n) => count + Math.max(0, n - 1),
        0,
      ),
      otherLintFindings: results
        .flatMap((result) => result.messages)
        .filter((message) => message.ruleId !== "complexity").length,
    },
    null,
    2,
  ),
);
