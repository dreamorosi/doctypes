import { existsSync, globSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** Checks that a built site rendered every page and that links between them work. */
const [site] = process.argv.slice(2);
if (!site) throw new Error('Usage: node tests/site/check.ts <directory>');

const problems: string[] = [];
let links = 0;

const read = (file: string): string | undefined => {
  const path =
    existsSync(file) && statSync(file).isDirectory()
      ? join(file, 'index.html')
      : file;
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
};
const hasId = (html: string, id: string): boolean =>
  [`id="${id}"`, `id=${id}>`, `id=${id} `].some((text) => html.includes(text));

const pages = globSync('api/**/index.html', { cwd: site });
for (const page of pages) {
  const file = resolve(site, page);
  const html = readFileSync(file, 'utf8');
  const article = html.slice(html.indexOf('<article'));
  const prose = article.replace(/<pre[\s\S]*?<\/pre>/g, '');
  if (/\{ ?#\w|!!! warning|\]\([^)\s]+\)/.test(prose)) {
    problems.push(`${page}: contains Markdown that wasn't rendered`);
  }
  for (const [, href = ''] of article.matchAll(/<a [^>]*href="?([^"\s>]+)/g)) {
    if (/^[a-z]+:/.test(href) || !href.includes('#')) continue;
    links++;
    const [path, id = ''] = href.split('#');
    const target = path ? read(resolve(dirname(file), path)) : html;
    if (!target || (id && !hasId(target, id))) {
      problems.push(`${page}: broken link to ${href}`);
    }
  }
}

if (pages.length === 0 || links === 0) problems.push('No pages or links found');
for (const problem of problems) console.error(problem);
console.log(`${site}: ${pages.length} pages, ${links} links`);
process.exitCode = problems.length > 0 ? 1 : 0;
