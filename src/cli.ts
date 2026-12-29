#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { generate, writePages } from './build.ts';
import { ConfigError, loadConfig } from './config.ts';
import type { Diagnostic } from './model.ts';

const USAGE = `Usage: doctypes <command> [options]

Commands:
  build    Generate the pages
  check    Report problems without writing files

Options:
  -c, --config <file>  Config file (default: doctypes.config.ts)
      --strict         Exit with an error if there are any problems
      --verbose        List every problem instead of a summary
  -h, --help           Show this help`;

const format = ({ code, location, message }: Diagnostic): string =>
  `${location ? `${location.file}:${location.line} ` : ''}${code}: ${message}`;

const main = async (): Promise<number> => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: 'string', short: 'c' },
      strict: { type: 'boolean', default: false },
      verbose: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const [command] = positionals;
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  if (command !== 'build' && command !== 'check') {
    console.error(USAGE);
    return 2;
  }

  const start = performance.now();
  const config = await loadConfig(values.config);
  const { diagnostics, pages } = generate(config);
  if (command === 'build') writePages(config, pages);

  if (values.verbose || command === 'check') {
    for (const diagnostic of diagnostics) console.error(format(diagnostic));
  }
  const counts = Object.entries(
    Object.groupBy(diagnostics, ({ code }) => code),
  ).map(([code, items]) => `${items?.length} ${code}`);
  const seconds = ((performance.now() - start) / 1000).toFixed(1);
  console.log(
    `${command === 'build' ? 'Wrote' : 'Checked'} ${pages.size} pages in ${seconds}s. Problems: ${counts.join(', ') || 'none'}`,
  );
  return values.strict && diagnostics.length > 0 ? 1 : 0;
};

try {
  process.exitCode = await main();
} catch (error) {
  const isUsageError =
    error instanceof ConfigError ||
    (error instanceof TypeError && 'code' in error);
  console.error(isUsageError ? error.message : error);
  process.exitCode = 2;
}
