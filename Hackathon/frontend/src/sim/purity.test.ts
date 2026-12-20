import { describe, expect, it } from 'vitest';

// sim/ is imported by the backend Lambdas: it must run in a browser and in Node unchanged.
const sources = import.meta.glob<string>(['./*.ts', '!./*.test.ts'], { query: '?raw', import: 'default', eager: true });
const files = Object.keys(sources).map((k) => k.slice(2));
const read = (f: string) => sources[`./${f}`];
const banned = [
  /\bwindow\b/,
  /\bdocument\b/,
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bnavigator\b/,
  /\bfetch\(/,
  /\bperformance\./,
  /\bDate\.now\(/,
  /\bnew Date\(/,
  /Math\.random\(/,
  /\bprocess\./,
  /\brequire\(/,
  /from ['"](node:|fs|path|react)/,
  /import\.meta/,
];

describe('sim/ is pure and portable', () => {
  it.each(files)('%s uses no browser, Node, clock or randomness APIs', (f: string) => {
    const src = read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    for (const re of banned) expect(src, `${f} matches ${re}`).not.toMatch(re);
  });

  it('only imports from sim/ and the contract', () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const f of files) {
      const src = read(f);
      for (const m of src.matchAll(/from ['"]([^'"]+)['"]/g)) expect([`${f}: ${m[1]}`]).toEqual([expect.stringMatching(/: (\.\/[\w-]+|\.\.\/types)$/)]);
    }
  });
});
