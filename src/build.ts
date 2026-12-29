import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { ConfigError, type DoctypesConfig } from './config.ts';
import { extract } from './extract.ts';
import type { Diagnostic, SymbolDoc } from './model.ts';
import { openProject, type Package } from './project.ts';
import { GENERATED_MARKER, type Page, render } from './render.ts';

export interface BuildResult {
  /** Markdown keyed by path relative to `outDir`. */
  pages: Map<string, string>;
  diagnostics: Diagnostic[];
}

type ResolvedConfig = DoctypesConfig & { root: string };

/** Assigns symbols to pages, and reports the ones that have none. */
const planPages = (
  config: ResolvedConfig,
  packages: Map<string, Package>,
  symbols: SymbolDoc[],
  report: (diagnostic: Diagnostic) => void,
): Page[] => {
  const placed = new Set<SymbolDoc>();
  const candidatesOf = (page: DoctypesConfig['pages'][number]) => {
    const target = packages.get(page.package);
    if (!target) {
      throw new ConfigError(`${page.path}: unknown package ${page.package}`);
    }
    const importPaths = (page.entryPoints ?? ['.']).map((subpath) => {
      const entryPoint = target.entryPoints.get(subpath);
      if (!entryPoint) {
        throw new ConfigError(
          `${page.path}: ${page.package} has no entry point "${subpath}". Available: ${[...target.entryPoints.keys()].join(', ')}`,
        );
      }
      return entryPoint.importPath;
    });
    return symbols.filter(
      (symbol) =>
        symbol.packageName === page.package &&
        symbol.importPaths.some((path) => importPaths.includes(path)),
    );
  };

  const listed = new Map<string, SymbolDoc[]>();
  for (const page of config.pages) {
    const output = relative(config.outDir, join(config.outDir, page.path));
    if (
      output.startsWith('..') ||
      isAbsolute(page.path) ||
      !output.endsWith('.md')
    ) {
      throw new ConfigError(`${page.path}: must be a .md path inside outDir`);
    }
    if (!page.symbols) continue;
    const candidates = candidatesOf(page);
    listed.set(
      page.path,
      page.symbols.flatMap((name) => {
        const matches = candidates.filter((symbol) => symbol.name === name);
        if (matches.length === 0) {
          throw new ConfigError(
            `${page.path}: ${name} isn't exported by the page's entry points, or is internal`,
          );
        }
        for (const match of matches) placed.add(match);
        return matches;
      }),
    );
  }

  const pages = config.pages.map((page): Page => {
    const own =
      listed.get(page.path) ??
      candidatesOf(page).filter((symbol) => !placed.has(symbol));
    for (const symbol of own) placed.add(symbol);
    return {
      path: page.path,
      title: page.title,
      ...(page.description && { description: page.description }),
      showProtected: page.showProtected ?? config.showProtected ?? false,
      symbols: own,
    };
  });

  const ignored = new Set(config.ignoreEntryPoints);
  for (const symbol of symbols) {
    if (
      !placed.has(symbol) &&
      !symbol.importPaths.every((path) => ignored.has(path))
    ) {
      report({
        code: 'unplaced-export',
        message: `${symbol.name} (${symbol.importPaths.join(', ')}) isn't on any page`,
        location: symbol.source,
      });
    }
    if (
      placed.has(symbol) &&
      !symbol.comment?.body &&
      !symbol.comment?.deprecated
    ) {
      report({
        code: 'undocumented',
        message: `${symbol.name} has no description`,
        location: symbol.source,
      });
    }
  }
  return pages;
};

/** Generates the pages in memory. */
export const generate = (config: ResolvedConfig): BuildResult => {
  using project = openProject(config);
  const diagnostics = new Map<string, Diagnostic>();
  const report = (diagnostic: Diagnostic) => {
    const { code, location, message } = diagnostic;
    diagnostics.set(
      [code, location?.file, location?.line, message].join('\0'),
      diagnostic,
    );
  };
  const documented = new Set(config.pages.map((page) => page.package));
  const symbols = extract(project, documented, report);
  const pages = planPages(config, project.packages, symbols, report);
  const markdown = render(pages, config, report);

  return { pages: markdown, diagnostics: [...diagnostics.values()] };
};

/** Writes pages to disk and removes generated pages that no longer exist. */
export const writePages = (
  { root, outDir }: ResolvedConfig,
  pages: Map<string, string>,
): void => {
  const directory = resolve(root, outDir);
  if (existsSync(directory)) {
    for (const file of readdirSync(directory, {
      recursive: true,
      encoding: 'utf8',
    })) {
      const path = join(directory, file);
      if (
        file.endsWith('.md') &&
        !pages.has(file.replaceAll('\\', '/')) &&
        readFileSync(path, 'utf8').includes(GENERATED_MARKER)
      ) {
        rmSync(path);
      }
    }
  }
  for (const [path, content] of pages) {
    const file = join(directory, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
};
