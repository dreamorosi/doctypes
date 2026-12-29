# doctypes

Generates curated API reference pages from TypeScript source, as Markdown for [Zensical](https://zensical.org) and MkDocs Material.

> This is an early version, so options and output may change before 1.0.

- You choose the pages and what goes on them. `doctypes` tells you what's missing.
- Reads source files through the TypeScript 7.1 API, so packages don't need to be built first.
- Finds broken `{@link}`s, unclosed code blocks and `@param`s that don't match.

## Installation

```sh
npm install --save-dev @dreamorosi/doctypes
```

## Usage

Create `doctypes.config.ts`, or `doctypes.config.mts` if your root `package.json` doesn't have `"type": "module"`:

```ts
import { defineConfig } from '@dreamorosi/doctypes';

export default defineConfig({
  packages: ['packages/*'],
  outDir: 'docs/api',
  sourceUrl: 'https://github.com/me/repo/blob/main/{path}#L{line}',
  pages: [
    {
      path: 'cart.md',
      title: 'Cart',
      package: '@shop/cart',
      symbols: ['Cart'],
    },
    // Without `symbols`, a page shows every export not listed elsewhere.
    {
      path: 'types.md',
      title: 'Types',
      package: '@shop/cart',
      entryPoints: ['./types'],
    },
  ],
});
```

Then run `npx doctypes build`, or `npx doctypes check --strict` in CI. Add the pages to `nav` in your site's config.

The site needs the `admonition`, `attr_list`, `tables` and `pymdownx.superfences` Markdown extensions.

## Options

- `showProtected`: show `protected` members, for the whole project or one page. Off by default.
- `externalLinks`: URLs for names documented elsewhere, such as types from your dependencies.

The comments in [`src/config.ts`](src/config.ts) describe every option, and [`examples/powertools.config.ts`](examples/powertools.config.ts) is a complete example.

## Requirements

- Node.js 22.18 or later
- ESM packages whose `exports` point to files compiled from `rootDir` to `outDir`

## Development

```sh
npm install
npm run lint && npm run typecheck && npm test
npm run test:site # needs `pip install -r tests/site/requirements.txt`
POWERTOOLS_DIR=/path/to/checkout node src/cli.ts build -c examples/powertools.config.ts
```

Read [`PROVENANCE.md`](PROVENANCE.md) before contributing.

To release a version, change it with `npm version <version> --no-git-tag-version`, merge that to `main`, then create a GitHub release with the tag `v<version>`. The [release workflow](.github/workflows/release.yml) publishes it to npm.

## License

MIT
