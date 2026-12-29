import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { API, type Program } from 'typescript/sync';
import { ConfigError, type DoctypesConfig } from './config.ts';

export interface EntryPoint {
  /** The path users import, such as `@scope/name/types`. */
  importPath: string;
  /** Absolute path of the source file. */
  file: string;
}

export interface Package {
  name: string;
  /** Keyed by subpath, as written in `exports`. */
  entryPoints: Map<string, EntryPoint>;
}

export interface Project {
  root: string;
  program: Program;
  packages: Map<string, Package>;
  [Symbol.dispose](): void;
}

type ExportTarget =
  string | null | ExportTarget[] | { [key: string]: ExportTarget };

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts'];

const targetFiles = (target: ExportTarget): string[] => {
  if (typeof target === 'string') return [target];
  if (!target) return [];
  return Object.values(target).flatMap(targetFiles);
};

/** Normalizes the shorthand forms of `exports` to a map of subpaths. */
const readExports = (manifest: {
  exports?: ExportTarget;
  types?: string;
  main?: string;
}): Record<string, ExportTarget> => {
  const { exports } = manifest;
  if (!exports) return { '.': manifest.types ?? manifest.main ?? './index.js' };
  if (typeof exports === 'string' || Array.isArray(exports)) {
    return { '.': exports };
  }
  return Object.keys(exports).some((key) => key.startsWith('.'))
    ? exports
    : { '.': exports };
};

const expandPackages = (root: string, patterns: string[]): string[] =>
  patterns.flatMap((pattern) => {
    if (!pattern.endsWith('/*')) return [resolve(root, pattern)];
    const parent = resolve(root, pattern.slice(0, -2));
    return readdirSync(parent, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(parent, entry.name))
      .filter((directory) => existsSync(join(directory, 'package.json')))
      .sort();
  });

/**
 * Opens the packages as a single program. Imports between packages resolve to
 * their source, so nothing has to be built first.
 */
export const openProject = (
  config: DoctypesConfig & { root: string },
): Project => {
  const { root } = config;
  const api = new API({ cwd: root });
  try {
    const packages = new Map<string, Package>();
    const paths: Record<string, string[]> = {};

    for (const directory of expandPackages(root, config.packages)) {
      const manifest = JSON.parse(
        readFileSync(join(directory, 'package.json'), 'utf8'),
      );
      const tsconfig = join(directory, 'tsconfig.json');
      const {
        outDir = join(directory, 'dist'),
        rootDir = join(directory, 'src'),
      } = existsSync(tsconfig) ? api.parseConfigFile(tsconfig).options : {};

      const toSource = (target: ExportTarget): string | undefined => {
        for (const file of targetFiles(target)) {
          const output = relative(outDir, resolve(directory, file));
          if (output.startsWith('..')) continue;
          const base = resolve(rootDir, output).replace(
            /(\.d)?\.[cm]?[jt]sx?$/,
            '',
          );
          for (const extension of SOURCE_EXTENSIONS) {
            const source = `${base}${extension}`;
            if (source.includes('*') || existsSync(source)) return source;
          }
        }
        return undefined;
      };

      const entryPoints = new Map<string, EntryPoint>();
      for (const [subpath, target] of Object.entries(readExports(manifest))) {
        const file = toSource(target);
        if (!file) continue;
        const importPath = `${manifest.name}${subpath.slice(1)}`;
        paths[importPath] = [file];
        if (!subpath.includes('*')) {
          entryPoints.set(subpath, { importPath, file });
        }
      }
      packages.set(manifest.name, { name: manifest.name, entryPoints });
    }

    const tsconfig = resolve(root, config.tsconfig ?? 'tsconfig.json');
    if (!existsSync(tsconfig)) {
      throw new ConfigError(`tsconfig not found: ${tsconfig}`);
    }
    const {
      rootDir: _rootDir,
      outDir: _outDir,
      tsBuildInfoFile: _tsBuildInfoFile,
      ...options
    } = api.parseConfigFile(tsconfig).options;
    const program = api.createProgram(
      [...packages.values()].flatMap(({ entryPoints }) =>
        [...entryPoints.values()].map(({ file }) => file),
      ),
      {
        ...options,
        composite: false,
        incremental: false,
        declaration: false,
        declarationMap: false,
        noEmit: true,
        paths,
      },
    );
    return { root, program, packages, [Symbol.dispose]: () => api.close() };
  } catch (error) {
    api.close();
    throw error;
  }
};
