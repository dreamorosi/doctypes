const STRING_OR_COMMENT =
  /('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\[\s\S]|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;

/** Removes comments from code, along with the lines they leave empty. */
export const stripComments = (code: string): string => {
  if (!code.includes('/*') && !code.includes('//')) return code;
  return code
    .replace(STRING_OR_COMMENT, (_match, text?: string) => text ?? '\0')
    .replace(/^[^\S\n]*(?:\0[^\S\n]*)+\n/gm, '')
    .replace(/[^\S\n]*\0/g, '');
};

/** Removes up to `indent` leading spaces from every line after the first. */
export const dedent = (code: string, indent: number): string =>
  code
    .trim()
    .split('\n')
    .map((line, index) =>
      index === 0
        ? line
        : line.slice(Math.min(indent, line.search(/\S|$/))).trimEnd(),
    )
    .join('\n');

/** Puts a type on one line. */
export const collapse = (code: string): string =>
  code
    .replace(/\s+/g, ' ')
    .replace(/([<([]) /g, '$1')
    .replace(/,? ([>)\]])/g, '$1');

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '|': '&#124;',
  '*': '&#42;',
  _: '&#95;',
  '[': '&#91;',
  ']': '&#93;',
  '`': '&#96;',
  '{': '&#123;',
  '}': '&#125;',
  '\\': '&#92;',
};

/** Escapes text for use inside an HTML element in Markdown, including tables. */
export const escapeHtml = (text: string): string =>
  text.replace(/[&<>|*_[\]`{}\\]/g, (character) => ENTITIES[character] ?? '');
