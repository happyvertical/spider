import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DomAdapter } from './dom';

// Any executed script would request /ran, so the request log covers execution too.
const html = (origin: string) => `<head>
  <link rel="stylesheet" href="/style.css">
  <script src="/external.js"></script>
  <script>fetch('${origin}/ran');</script>
  <script type="module">fetch('${origin}/ran');</script>
</head>
<body>
  <iframe src="/frame.html"></iframe>
  <a href="/next">Next</a>
</body>`;

describe('DomAdapter host isolation', () => {
  let cleanup: (() => Promise<unknown>) | undefined;

  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it('parses fetched HTML without running scripts or loading subresources', async () => {
    const requests: string[] = [];
    const server = createServer((request, response) => {
      requests.push(request.url ?? '');
      response.writeHead(200, { 'Content-Type': 'text/html' });
      response.end(html(`http://${request.headers.host}`));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const cacheDir = await mkdtemp(join(tmpdir(), 'spider-dom-'));
    cleanup = async () => {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      await rm(cacheDir, { recursive: true, force: true });
    };
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const page = await new DomAdapter({ adapter: 'dom', cacheDir }).fetch(
      `${origin}/`,
      { cache: false },
    );
    await new Promise((done) => setTimeout(done, 100));

    expect(requests).toEqual(['/']);
    expect(page.content).toContain('href="/style.css"');
    expect(page.content).toContain('src="/frame.html"');
    expect(page.links.map((link) => link.href)).toContain(`${origin}/next`);
  });
});
