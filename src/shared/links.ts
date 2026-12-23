import { type DefaultTreeAdapterTypes, parse } from 'parse5';
import type { Link } from './types';

interface ParsedAnchor {
  attributes: Map<string, string>;
  text: string;
}

function splitClasses(value?: string): string[] | undefined {
  const classes = value?.split(/\s+/).filter((className) => className.trim());
  return classes && classes.length > 0 ? classes : undefined;
}

export function resolveHref(href: string, baseUrl: string): string {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return href;
  }
}

/**
 * Collect `<a href>` elements in document order, with their attributes and text.
 *
 * Walks the tree with an explicit stack and builds the document text once, so
 * deeply nested pages neither overflow the call stack nor take quadratic time.
 */
function parseAnchors(html: string): ParsedAnchor[] {
  const found: {
    attributes: Map<string, string>;
    start: number;
    end: number;
  }[] = [];
  const text: string[] = [];
  let textLength = 0;
  const stack: (DefaultTreeAdapterTypes.Node | (() => void))[] = [parse(html)];

  while (stack.length > 0) {
    const item = stack.pop();

    if (!item) {
      continue;
    }

    if (typeof item === 'function') {
      item();
      continue;
    }

    if ('value' in item) {
      text.push(item.value);
      textLength += item.value.length;
      continue;
    }

    if ('tagName' in item && item.tagName === 'a') {
      const attributes = new Map(
        item.attrs.map(({ name, value }) => [name, value]),
      );

      if (attributes.has('href')) {
        const anchor = { attributes, start: textLength, end: textLength };
        found.push(anchor);
        stack.push(() => {
          anchor.end = textLength;
        });
      }
    }

    // Template contents live in a separate fragment, not in childNodes.
    const parent = 'content' in item ? item.content : item;

    if ('childNodes' in parent) {
      for (let index = parent.childNodes.length - 1; index >= 0; index -= 1) {
        stack.push(parent.childNodes[index]);
      }
    }
  }

  const documentText = text.join('');

  return found.map(({ attributes, start, end }) => ({
    attributes,
    text: documentText.slice(start, end),
  }));
}

export function extractHtmlLinks(html: string, baseUrl: string): Link[] {
  const links: Link[] = [];
  const seen = new Set<string>();

  for (const { attributes, text } of parseAnchors(html)) {
    const href = attributes.get('href');

    if (!href) {
      continue;
    }

    const absoluteHref = resolveHref(href, baseUrl);
    if (seen.has(absoluteHref)) {
      continue;
    }

    seen.add(absoluteHref);
    links.push({
      href: absoluteHref,
      text: text.trim(),
      title: attributes.get('title'),
      ariaLabel: attributes.get('aria-label'),
      rel: attributes.get('rel'),
      target: attributes.get('target'),
      classes: splitClasses(attributes.get('class')),
    });
  }

  return links;
}

export async function extractBrowserLinks(page: {
  evaluate: <T>(fn: () => T) => Promise<T>;
}): Promise<Link[]> {
  return page.evaluate(() => {
    const linkMap = new Map<string, Link>();

    document.querySelectorAll('a[href]').forEach((anchor) => {
      const link = anchor as HTMLAnchorElement;
      const href = link.href;

      if (linkMap.has(href)) {
        return;
      }

      const className =
        typeof link.className === 'string' ? link.className : undefined;

      linkMap.set(href, {
        href,
        text: link.textContent?.trim() || '',
        title: link.title || undefined,
        ariaLabel: link.getAttribute('aria-label') || undefined,
        rel: link.rel || undefined,
        target: link.target || undefined,
        classes: className
          ? className.split(/\s+/).filter((className) => className.trim())
          : undefined,
      });
    });

    return Array.from(linkMap.values());
  });
}
