import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface PageConfig {
  /** Output path relative to `outDir`, ending in `.md`. */
  path: string;
  title: string;
  /** Markdown shown under the title. */
  description?: string;
  /** Name of the package to document. */
  package: string;
  /**
   * Entry points to document, as written in the package's `exports`.
   * @default ['.']
   */
  entryPoints?: string[];
  /**
   * Exports to show, in order. When omitted, the page shows every export of its
   * entry points that no other page lists by name.
   */
  symbols?: string[];
  /** Overrides the project's `showProtected` for this page. */
  showProtected?: boolean;
}

export interface DoctypesConfig {
  /**
   * Project root. Other paths are relative to it.
   * @default the directory of the config file
   */
  root?: string;
  /** Package directories. A trailing `/*` matches every package in a directory. */
  packages: string[];
  /**
   * Config file providing the compiler options.
   * @default 'tsconfig.json'
   */
  tsconfig?: string;
  /** Where to write the pages. */
  outDir: string;
  /** Link to source code, with `{path}` and `{line}` placeholders. */
  sourceUrl?: string;
  /** URLs for names documented elsewhere, such as types from dependencies. */
  externalLinks?: Record<string, string>;
  /** Entry points that don't need a page, as full import paths. */
  ignoreEntryPoints?: string[];
  /**
   * Whether to show `protected` members, which matter to people extending a class.
   * @default false
   */
  showProtected?: boolean;
  pages: PageConfig[];
}

/** Provides type checking and completion in a config file. */
export const defineConfig = (config: DoctypesConfig): DoctypesConfig => config;

const CONFIG_FILES = [
  'doctypes.config.ts',
  'doctypes.config.mts',
  'doctypes.config.js',
  'doctypes.config.mjs',
];

export class ConfigError extends Error {
  override name = 'ConfigError';
}

/** Loads a config file and makes its `root` absolute. */
export const loadConfig = async (
  path?: string,
  cwd = process.cwd(),
): Promise<DoctypesConfig & { root: string }> => {
  const file = path
    ? resolve(cwd, path)
    : CONFIG_FILES.map((name) => resolve(cwd, name)).find(existsSync);
  if (!file || !existsSync(file)) {
    throw new ConfigError(
      `Config file not found: ${file ?? CONFIG_FILES.join(' or ')}`,
    );
  }
  const module = await import(pathToFileURL(file).href);
  const config: DoctypesConfig | undefined = module.default;
  if (!config?.packages || !config.pages || !config.outDir) {
    throw new ConfigError(
      `${file} must have a default export with "packages", "outDir" and "pages"`,
    );
  }
  return { ...config, root: resolve(file, '..', config.root ?? '.') };
};
