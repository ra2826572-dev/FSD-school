import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const cwd = process.cwd();
const outDir = path.resolve(cwd, 'out');
const distDir = path.resolve(cwd, 'dist');
const nextBin = path.resolve(cwd, 'node_modules', '.bin', 'next');

// Remove stale static export directories before building
fs.rmSync(outDir, { recursive: true, force: true });
fs.rmSync(distDir, { recursive: true, force: true });

// Ensure Next.js always receives NODE_ENV=production during builds
const buildEnv = { ...process.env, NODE_ENV: 'production' };

const result = spawnSync(nextBin, ['build'], {
  cwd,
  stdio: 'inherit',
  env: buildEnv,
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

if (!fs.existsSync(outDir)) {
  console.error('Expected Next.js static export directory "out" was not generated.');
  process.exit(1);
}

fs.cpSync(outDir, distDir, { recursive: true });

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('Build verification failed: dist/index.html is missing.');
  process.exit(1);
}

console.log('Build artifacts ready in out/ and dist/.');
