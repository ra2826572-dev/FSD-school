import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rawArgs = process.argv.slice(2);
let port = '3000';
let hostname = '0.0.0.0';
const passthroughArgs = [];

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg.startsWith('--port=')) {
    port = arg.slice('--port='.length) || port;
  } else if (arg === '--port' || arg === '-p') {
    if (rawArgs[i + 1]) {
      port = rawArgs[i + 1];
      i += 1;
    }
  } else if (arg.startsWith('--host=')) {
    hostname = arg.slice('--host='.length) || hostname;
  } else if (arg === '--host') {
    if (rawArgs[i + 1] && !rawArgs[i + 1].startsWith('-')) {
      hostname = rawArgs[i + 1];
      i += 1;
    }
  } else if (arg.startsWith('--hostname=')) {
    hostname = arg.slice('--hostname='.length) || hostname;
  } else if (arg === '--hostname' || arg === '-H') {
    if (rawArgs[i + 1]) {
      hostname = rawArgs[i + 1];
      i += 1;
    }
  } else {
    passthroughArgs.push(arg);
  }
}

// Forcefully free port 3000 / requested port
try {
  execSync(`fuser -k ${port}/tcp 2>/dev/null || true`, { stdio: 'ignore' });
  execSync(`npx kill-port ${port} 2>/dev/null || true`, { stdio: 'ignore' });
} catch {
  // Ignore
}

// Wait a moment for port release
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);

// Remove stale Turbopack dev cache so client chunks never mismatch across restarts/builds
try {
  fs.rmSync(path.resolve(process.cwd(), '.next', 'dev'), { recursive: true, force: true });
} catch {
  // Ignore cleanup errors
}

const nextBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'next');
const child = spawn(nextBin, ['dev', '-p', port, '-H', hostname, ...passthroughArgs], {
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'development' },
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    child.kill(signal);
  });
}

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
