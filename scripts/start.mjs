import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execSync } from 'node:child_process';

const rawArgs = process.argv.slice(2);
let port = Number(process.env.PORT || 3000);
let hostname = '0.0.0.0';

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg.startsWith('--port=')) {
    port = Number(arg.slice('--port='.length)) || port;
  } else if ((arg === '--port' || arg === '-p') && rawArgs[i + 1]) {
    port = Number(rawArgs[i + 1]) || port;
    i += 1;
  } else if (arg.startsWith('--host=')) {
    hostname = arg.slice('--host='.length) || hostname;
  } else if ((arg === '--host' || arg === '--hostname' || arg === '-H') && rawArgs[i + 1]) {
    hostname = rawArgs[i + 1];
    i += 1;
  }
}

try {
  execSync(`fuser -k ${port}/tcp 2>/dev/null || true`, { stdio: 'ignore' });
} catch {
  // Ignore
}

const outDir = path.resolve(process.cwd(), 'out');
const distDir = path.resolve(process.cwd(), 'dist');
const rootDir = fs.existsSync(outDir) ? outDir : distDir;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  let safePath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
  if (!safePath) safePath = 'index.html';

  let filePath = path.resolve(rootDir, safePath);
  if (!filePath.startsWith(rootDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    const htmlCandidate = `${filePath}.html`;
    if (fs.existsSync(htmlCandidate)) {
      filePath = htmlCandidate;
    } else {
      filePath = path.join(rootDir, 'index.html');
    }
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Build output not found. Run npm run build first.');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use.`);
  } else {
    console.error('Server error:', err);
  }
  process.exit(1);
});

server.listen(port, hostname, () => {
  console.log(`Next.js static server listening on http://${hostname}:${port}`);
});
