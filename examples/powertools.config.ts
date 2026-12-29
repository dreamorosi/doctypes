import { defineConfig } from '../src/index.ts';

const root = process.env.POWERTOOLS_DIR;
if (!root) throw new Error('Set POWERTOOLS_DIR to a Powertools checkout');

/** Documents Powertools for AWS Lambda. The checkout needs its dependencies installed, but not built. */
export default defineConfig({
  root,
  packages: ['packages/*'],
  outDir: 'docs/api',
  sourceUrl:
    'https://github.com/aws-powertools/powertools-lambda-typescript/blob/main/{path}#L{line}',
  pages: [
    {
      path: 'logger/logger.md',
      title: 'Logger',
      package: '@aws-lambda-powertools/logger',
      symbols: ['Logger'],
    },
    {
      path: 'logger/middleware.md',
      title: 'Middleware',
      package: '@aws-lambda-powertools/logger',
      entryPoints: ['./middleware'],
    },
    {
      path: 'logger/formatter.md',
      title: 'Formatter',
      package: '@aws-lambda-powertools/logger',
      symbols: ['LogFormatter', 'LogItem'],
    },
    {
      path: 'logger/types.md',
      title: 'Types and constants',
      package: '@aws-lambda-powertools/logger',
      entryPoints: ['.', './types', './correlationId'],
    },
    {
      path: 'parser/parser.md',
      title: 'Parser',
      package: '@aws-lambda-powertools/parser',
      entryPoints: ['.', './middleware', './errors'],
    },
    {
      path: 'parser/schemas.md',
      title: 'Schemas',
      package: '@aws-lambda-powertools/parser',
      entryPoints: ['./schemas'],
    },
    {
      path: 'parser/envelopes.md',
      title: 'Envelopes',
      package: '@aws-lambda-powertools/parser',
      entryPoints: ['./envelopes'],
    },
    {
      path: 'parser/helpers.md',
      title: 'Helpers',
      package: '@aws-lambda-powertools/parser',
      entryPoints: ['./helpers', './helpers/dynamodb'],
    },
    {
      path: 'parser/types.md',
      title: 'Types',
      package: '@aws-lambda-powertools/parser',
      entryPoints: ['./types'],
    },
  ],
});
