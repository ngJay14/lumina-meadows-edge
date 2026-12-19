import { spawn } from 'node:child_process';
import os from 'node:os';

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

const serverProc = spawn(
  process.execPath,
  ['--watch-path=server', '--watch-path=shared', 'server/multiplayer.mjs'],
  {
    stdio: 'inherit',
    env: { ...process.env, WS_PORT: process.env.WS_PORT || '3001' },
  }
);

const viteProc = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['vite', '--host'],
  {
    stdio: 'inherit',
    env: process.env,
  }
);

const lanIp = getLanIp();
console.log('\n[Lumina Co-op] Multiplayer WebSocket Server: ws://localhost:3001/ws');
if (lanIp) {
  console.log(`[Lumina Co-op] LAN URL for friends on same Wi-Fi: http://${lanIp}:5173/\n`);
}

function shutdown() {
  serverProc.kill();
  viteProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

serverProc.on('exit', (code) => {
  if (code !== null && code !== 0) {
    viteProc.kill();
    process.exit(code);
  }
});

viteProc.on('exit', (code) => {
  serverProc.kill();
  process.exit(code ?? 0);
});
