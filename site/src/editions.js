import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import MarkdownIt from 'markdown-it';

const markdown = new MarkdownIt({ html: false, linkify: false }).disable('autolink');
markdown.validateLink = (url) => /^https?:\/\//i.test(url) && URL.canParse(url);
// Preserve citation destinations after Markdown's entity decoding.
markdown.normalizeLink = (url) => url;
markdown.renderer.rules.image = () => '';

const { DIGEST_DEMO: demoSetting, DIGEST_EDITIONS_DIR: inputDirectory } = process.env;
export const demo = demoSetting === '1';

function selectDirectory() {
  if (demo && inputDirectory === undefined) return join(process.cwd(), 'samples');
  if (demoSetting === undefined && inputDirectory?.trim()) return inputDirectory;
  throw new Error('Set exactly one build input: DIGEST_DEMO=1 or DIGEST_EDITIONS_DIR=/path/to/editions.');
}

function isEditionName(name) {
  if (!/^\d{4}-\d{2}-\d{2}\.md$/.test(name) || name.startsWith('0000-')) return false;
  const date = new Date(name.slice(0, -3));
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === name.slice(0, -3);
}

function renderEdition(source) {
  const tokens = markdown.parse(source, {});
  // The route date supplies the main heading. Keep the edition's lead and each story in order.
  const sections = [[]];
  for (const token of tokens[0]?.tag === 'h1' ? tokens.slice(3) : tokens) {
    if (token.type === 'heading_open' && token.tag === 'h2' && token.level === 0) {
      sections.push([]);
    }
    sections.at(-1).push(token);
  }

  const [lead, ...stories] = sections;
  const render = (section) => markdown.renderer.render(section, markdown.options, {});
  return {
    lead: render(lead),
    stories: stories.map((story) => ({
      headline: render(story.slice(0, 3)),
      body: render(story.slice(3)),
    })),
  };
}

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

function readEditions(directory) {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    const input = demo ? 'the bundled samples directory' : 'DIGEST_EDITIONS_DIR';
    throw new Error(`Cannot read ${input} (${error.code}). Check that the directory exists and is readable.`);
  }
  const names = entries.filter((entry) => entry.isFile() && isEditionName(entry.name))
    .map((entry) => entry.name).sort().reverse();
  return names.map((name) => {
    let source;
    try {
      source = readFileSync(join(directory, name), 'utf8');
    } catch (error) {
      throw new Error(`Cannot read edition ${name} (${error.code}). Check the file permissions and rebuild.`);
    }
    const date = name.slice(0, -3);
    return { date, label: dateFormat.format(new Date(date)), ...renderEdition(source) };
  });
}

export const editions = readEditions(selectDirectory());

export function sitePath(route = '') {
  return import.meta.env.BASE_URL + route;
}

export function editionPath(date) {
  return sitePath(`editions/${date}/`);
}
