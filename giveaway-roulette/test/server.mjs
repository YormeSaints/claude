// Minimal static file server for the test suites — avoids needing a separate
// http-server process (or any dependency beyond Playwright) to run the tests.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.csv':  'text/csv; charset=utf-8',
  '.js':   'text/javascript; charset=utf-8',
  '.svg':  'image/svg+xml',
  '.json': 'application/json'
};

/** Serves `root` on `port`. Returns { url, close }. */
export async function startServer(root, port) {
  const server = createServer(async (req, res) => {
    // Strip the query string (the app appends ?output=csv to sheet URLs).
    const path = decodeURIComponent(req.url.split('?')[0]);
    // Keep traversal inside the root.
    const file = join(root, normalize(path).replace(/^(\.\.[/\\])+/, ''));
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });

  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise(r => server.close(r))
  };
}
