# Provenance

doctypes is an independent implementation. It is not derived from TypeDoc or any other documentation generator.

This is not a "clean room" claim. Much of the code is written with AI assistance, and the training data of those models may include similar projects.

## Rules

1. Do not open, copy or port the source code, tests, fixtures or templates of other documentation generators. This includes TypeDoc, its forks and plugins, mkdocstrings and its handlers, and API Extractor.
2. Work from public documentation, published type definitions of our dependencies, and code in this repository.
3. Write our own fixtures and page designs. Published API sites may be used to check coverage, not to copy layout or wording.
4. Record new references below.

## References

- TypeScript 7.1 announcement and the type definitions shipped in the `typescript` package
- Zensical documentation: <https://zensical.org/docs/>
- Python source of the Powertools for AWS Lambda documentation configuration (`mkdocs.yml`), for the curated page layout idea
- Powertools for AWS Lambda (TypeScript) source, used as a real-world input

While assessing whether to build this tool, TypeDoc's public issue and pull request discussions (#3098, #3163), package metadata and the mkdocstrings TypeScript handler's README were read. Their source code was not.
