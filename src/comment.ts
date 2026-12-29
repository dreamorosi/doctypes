import type { Comment, Diagnostic, SourceLocation } from './model.ts';

const TAG = /^@([a-zA-Z]+)(?:\s+|$)(.*)$/;
const INVISIBLE_BEFORE_DECORATOR = /[\u200B\u2060\u2063](?=@)/g;
const FENCE = /^\s*(`{3,}|~{3,})(.*)$/;

interface Block {
  tag: string;
  lines: string[];
}

const stripDelimiters = (raw: string): string[] =>
  raw
    // Invisible separators keep editors from reading decorators in examples as
    // tags, but break the code when it's copied.
    .replace(INVISIBLE_BEFORE_DECORATOR, '')
    .replace(/^\/\*\*/, '')
    .replace(/\*\/$/, '')
    .split(/\r?\n/)
    .map((line, index) =>
      (index === 0 ? line.trimStart() : line.replace(/^\s*\* ?/, '')).trimEnd(),
    );

/** Finds the line that closes the code block opened at `start`. */
const findFenceEnd = (lines: string[], start: number): number => {
  const marker = FENCE.exec(lines[start] ?? '')?.[1] ?? '```';
  return lines.findIndex((line, index) => {
    const match = index > start ? FENCE.exec(line) : null;
    return match?.[1]?.startsWith(marker) === true && match[2]?.trim() === '';
  });
};

/**
 * Splits a comment into its tags. Lines inside a code block never start a tag,
 * so decorators in examples are safe.
 */
const splitBlocks = (
  lines: string[],
  onUnclosedFence: (line: number) => void,
): Block[] => {
  const blocks: Block[] = [{ tag: '', lines: [] }];
  const append = (...added: string[]) => blocks.at(-1)?.lines.push(...added);

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? '';
    if (FENCE.test(line)) {
      let end = findFenceEnd(lines, index);
      if (end === -1) {
        onUnclosedFence(index);
        // Assume the block was meant to end before the next documentation tag.
        const next = lines.findIndex(
          (candidate, position) =>
            position > index &&
            /^@(param|returns?|see|throws|default|deprecated|template|typeParam)\b/.test(
              candidate,
            ),
        );
        end = next === -1 ? lines.length : next;
        const code = lines.slice(index, end);
        while (code.at(-1) === '') code.pop();
        append(...code, FENCE.exec(line)?.[1] ?? '```');
        index = end - 1;
        continue;
      }
      append(...lines.slice(index, end + 1));
      index = end;
      continue;
    }
    const match = TAG.exec(line);
    if (match?.[1]) {
      blocks.push({ tag: match[1], lines: match[2] ? [match[2]] : [] });
    } else {
      append(line);
    }
  }
  return blocks;
};

/** Splits `{Type} name - description`, where the type and dash are optional. */
const parseNamed = (text: string): [name: string, description: string] => {
  const match =
    /^(?:\{[^}]*\}\s*)?\[?([\w$.#-]+)(?:=[^\]]*)?\]?\s*(?:-\s*)?([\s\S]*)$/.exec(
      text,
    );
  return match ? [match[1] ?? '', (match[2] ?? '').trim()] : ['', text];
};

/** Parses the text of a doc comment, including its delimiters. */
export const parseComment = (
  raw: string,
  location: SourceLocation,
  report: (diagnostic: Diagnostic) => void = () => {},
): Comment => {
  const comment: Comment = {
    body: '',
    params: {},
    typeParams: {},
    properties: {},
    throws: [],
    see: [],
    hidden: false,
    location,
  };
  const body: string[] = [];
  const blocks = splitBlocks(stripDelimiters(raw), (line) =>
    report({
      code: 'unclosed-code-block',
      message: 'Code block is never closed',
      location: { file: location.file, line: location.line + line },
    }),
  );

  for (const { tag, lines } of blocks) {
    const text = lines.join('\n').trim();
    switch (tag) {
      case '':
      case 'remarks':
        if (text) body.push(text);
        break;
      case 'example': {
        // Text next to the tag is the example's title.
        const [first = '', ...rest] = lines;
        const titled = first !== '' && !FENCE.test(first) && rest.length > 0;
        body.push(titled ? `**${first}**\n\n${rest.join('\n').trim()}` : text);
        break;
      }
      case 'param': {
        const [name, description] = parseNamed(text);
        comment.params[name] = description;
        break;
      }
      case 'property':
      case 'prop': {
        const [name, description] = parseNamed(text);
        comment.properties[name] = description;
        break;
      }
      case 'template':
      case 'typeParam': {
        const [name, description] = parseNamed(text);
        comment.typeParams[name] = description;
        break;
      }
      case 'return':
      case 'returns':
        comment.returns = text.replace(/^(?:\{[^}]*\}\s*)?(?:-\s*)?/, '');
        break;
      case 'throws':
        comment.throws.push(text);
        break;
      case 'see':
        comment.see.push(text.replace(/^-\s*/, ''));
        break;
      case 'deprecated':
        comment.deprecated = text;
        break;
      case 'default':
      case 'defaultValue':
        comment.default = text;
        break;
      case 'internal':
      case 'hidden':
        comment.hidden = true;
        break;
    }
  }
  comment.body = body.filter(Boolean).join('\n\n');
  return comment;
};
