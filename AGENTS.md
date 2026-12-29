# Agent instructions

- Read and follow [`PROVENANCE.md`](PROVENANCE.md). Never open the source, tests or templates of other documentation generators, including copies in `node_modules`.
- The pipeline is `extract` → `model` → `render`. Only `project.ts` and `extract.ts` may import `typescript`; `render.ts` works from the plain model.
- Keep project-specific conventions in the user's config, not in the tool.
- Runtime dependencies: `typescript` only. Discuss before adding another.
- Verify with `npm run lint`, `npm run typecheck` and `npm test`.
