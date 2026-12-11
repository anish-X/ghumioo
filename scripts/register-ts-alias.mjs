import { existsSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const rootUrl = new URL("../", import.meta.url);
const serverOnlyEmptyUrl = new URL("../node_modules/server-only/empty.js", import.meta.url).href;
const extensions = [".ts", ".tsx", ".mts", ".js", ".mjs", "/index.ts", "/index.js"];

function isRegularFile(filePath) {
  return existsSync(filePath) && statSync(filePath).isFile();
}

function resolveWithExtensions(baseUrl) {
  const filePath = fileURLToPath(baseUrl);
  if (isRegularFile(filePath)) {
    return baseUrl.href;
  }
  for (const ext of extensions) {
    const candidate = `${filePath}${ext}`;
    if (isRegularFile(candidate)) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: serverOnlyEmptyUrl, shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      const target = new URL(`src/${specifier.slice(2)}`, rootUrl);
      const resolved = resolveWithExtensions(target);
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL) {
      const target = new URL(specifier, context.parentURL);
      const resolved = resolveWithExtensions(target);
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith("file://") && (url.endsWith(".ts") || url.endsWith(".tsx") || url.endsWith(".mts"))) {
      const sourceText = readFileSync(fileURLToPath(url), "utf8");
      const transpiled = ts.transpileModule(sourceText, {
        fileName: fileURLToPath(url),
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
        },
      });
      return {
        format: "module",
        source: transpiled.outputText,
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});
