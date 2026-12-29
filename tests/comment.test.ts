import { describe, expect, it } from 'vitest';
import { parseComment } from '../src/comment.ts';
import type { Diagnostic } from '../src/model.ts';

const location = { file: 'a.ts', line: 10 };

describe('parseComment', () => {
  it('reads tags and removes types from parameters', () => {
    const comment = parseComment(
      `/**
 * Does a thing.
 *
 * @param {object} options
 * @param {string} options.name - the name
 * @returns the result
 * @see https://example.com
 */`,
      location,
    );

    expect(comment).toMatchObject({
      body: 'Does a thing.',
      params: { options: '', 'options.name': 'the name' },
      returns: 'the result',
      see: ['https://example.com'],
    });
  });

  it('ignores tags inside code blocks', () => {
    const comment = parseComment(
      '/**\n * @example\n * ```ts\n * @param()\n * run();\n * ```\n */',
      location,
    );

    expect(comment.body).toBe('```ts\n@param()\nrun();\n```');
    expect(comment.params).toEqual({});
  });

  it('removes invisible characters before decorators', () => {
    const comment = parseComment(
      '/**\n * ```ts\n * \u2063@inject()\n * ```\n */',
      location,
    );

    expect(comment.body).toBe('```ts\n@inject()\n```');
  });

  it('closes and reports a code block that never ends', () => {
    const diagnostics: Diagnostic[] = [];

    const comment = parseComment(
      '/**\n * ```ts\n * run();\n *\n * @param a - first\n */',
      location,
      (diagnostic) => diagnostics.push(diagnostic),
    );

    expect(comment.body).toBe('```ts\nrun();\n```');
    expect(comment.params).toEqual({ a: 'first' });
    expect(diagnostics).toMatchObject([
      { code: 'unclosed-code-block', location: { line: 11 } },
    ]);
  });
});
