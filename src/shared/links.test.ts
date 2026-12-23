import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { extractBrowserLinks, extractHtmlLinks, resolveHref } from './links';

const originalDocument = globalThis.document;

afterEach(() => {
  globalThis.document = originalDocument;
});

describe('link utilities', () => {
  it('resolves valid hrefs and preserves invalid ones', () => {
    expect(resolveHref('/docs', 'https://example.com/base/')).toBe(
      'https://example.com/docs',
    );
    expect(resolveHref('http://[invalid', 'not-a-base-url')).toBe(
      'http://[invalid',
    );
  });

  it('extracts unique HTML links with metadata', () => {
    const links = extractHtmlLinks(
      `
        <a href="/docs" title="Docs" aria-label="Docs link" rel="nofollow" target="_blank" class="primary  docs">Docs</a>
        <a href="/docs">Duplicate</a>
        <a href="/plain">Plain</a>
      `,
      'https://example.com/base/',
    );

    expect(links).toEqual([
      {
        href: 'https://example.com/docs',
        text: 'Docs',
        title: 'Docs',
        ariaLabel: 'Docs link',
        rel: 'nofollow',
        target: '_blank',
        classes: ['primary', 'docs'],
      },
      {
        href: 'https://example.com/plain',
        text: 'Plain',
        title: undefined,
        ariaLabel: undefined,
        rel: undefined,
        target: undefined,
        classes: undefined,
      },
    ]);
  });

  it('reads links in templates, SVG and nested markup', () => {
    const links = extractHtmlLinks(
      `<template><a href="/template">In <b>template</b></a></template>
       <svg><a xlink:href="/svg"><text>In SVG</text></a></svg>
       <!-- <a href="/comment">Comment</a> -->
       <a href="">Empty</a><a>No href</a>
       <a href="/amp?a=1&amp;b=2">A &amp; B<!-- hidden --></a>`,
      'https://example.com/',
    );

    expect(links.map(({ href, text }) => [href, text])).toEqual([
      ['https://example.com/template', 'In template'],
      ['https://example.com/svg', 'In SVG'],
      ['https://example.com/amp?a=1&b=2', 'A & B'],
    ]);
  });

  it('handles deeply nested markup inside a link', () => {
    const links = extractHtmlLinks(
      `<a href="/deep">${'<b>'.repeat(20_000)}deep</a>`,
      'https://example.com/',
    );

    expect(links[0]).toMatchObject({
      href: 'https://example.com/deep',
      text: 'deep',
    });
  });

  it('keeps carriage returns inside tables, as browsers do', () => {
    const links = extractHtmlLinks(
      '<a href="/next"><table><tr><td>First</td></tr>&#13;</table>Second</a>',
      'https://example.com/',
    );

    expect(links[0]?.text).toBe('First\rSecond');
  });

  it('handles unpaired surrogates in the input', () => {
    const links = extractHtmlLinks(
      '<a href="/ok">\udc00\udc00</a>',
      'https://example.com/',
    );

    expect(links[0]?.href).toBe('https://example.com/ok');
  });

  it('extracts browser links with metadata and de-duplicates hrefs', async () => {
    const window = new Window();
    window.document.body.innerHTML = `
      <a href="https://example.com/a" title="A" aria-label="Alpha" rel="external" target="_blank" class="one two">Alpha</a>
      <a href="https://example.com/a">Duplicate</a>
      <a href="https://example.com/b">Beta</a>
    `;
    globalThis.document = window.document;

    const links = await extractBrowserLinks({
      evaluate: async (fn) => fn(),
    });

    expect(links).toEqual([
      {
        href: 'https://example.com/a',
        text: 'Alpha',
        title: 'A',
        ariaLabel: 'Alpha',
        rel: 'external',
        target: '_blank',
        classes: ['one', 'two'],
      },
      {
        href: 'https://example.com/b',
        text: 'Beta',
        title: undefined,
        ariaLabel: undefined,
        rel: undefined,
        target: undefined,
        classes: undefined,
      },
    ]);
  });
});
