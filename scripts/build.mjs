import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const cwd = process.cwd();
const nextDir = path.resolve(cwd, '.next');
const nextBin = path.resolve(cwd, 'node_modules', '.bin', 'next');

// Remove stale Next.js build output before building
fs.rmSync(nextDir, { recursive: true, force: true });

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

if (!fs.existsSync(path.join(nextDir, 'BUILD_ID'))) {
  console.error('Expected Next.js production build in ".next" was not generated.');
  process.exit(1);
}

console.log('Next.js production build ready in .next/.');
