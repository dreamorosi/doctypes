#!/usr/bin/env bash
# Builds the generated pages with each supported site generator.
set -euo pipefail
cd "$(dirname "$0")"

rm -rf docs site site-mkdocs
node ../../src/cli.ts build -c doctypes.config.ts
echo '# Home' > docs/index.md

zensical build --strict
node check.ts site

NO_MKDOCS_2_WARNING=1 mkdocs build --strict -d site-mkdocs
node check.ts site-mkdocs
