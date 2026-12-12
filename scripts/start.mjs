import { spawn, execSync } from 'node:child_process';
import path from 'node:path';

const rawArgs = process.argv.slice(2);
let port = process.env.PORT || '3000';
let hostname = '0.0.0.0';
const passthroughArgs = [];

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg.startsWith('--port=')) {
    port = arg.slice('--port='.length) || port;
  } else if ((arg === '--port' || arg === '-p') && rawArgs[i + 1]) {
    port = rawArgs[i + 1];
    i += 1;
  } else if (arg.startsWith('--host=')) {
    hostname = arg.slice('--host='.length) || hostname;
  } else if (arg.startsWith('--hostname=')) {
    hostname = arg.slice('--hostname='.length) || hostname;
  } else if ((arg === '--host' || arg === '--hostname' || arg === '-H') && rawArgs[i + 1]) {
    hostname = rawArgs[i + 1];
    i += 1;
  } else {
    passthroughArgs.push(arg);
  }
}

try {
  execSync(`fuser -k ${port}/tcp 2>/dev/null || true`, { stdio: 'ignore' });
} catch {
  // Ignore
}

const nextBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'next');
const child = spawn(nextBin, ['start', '-p', String(port), '-H', hostname, ...passthroughArgs], {
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production' },
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    child.kill(signal);
  });
}

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
