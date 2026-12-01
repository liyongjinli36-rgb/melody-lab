import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const BACKEND_HOST = '127.0.0.1';
const BACKEND_PORT = 8000;
const FRONTEND_HOST = '127.0.0.1';
const FRONTEND_PORT = 5173;
const APP_URL = `http://localhost:${FRONTEND_PORT}`;

const isWin = process.platform === 'win32';
const venvUvicorn = isWin
  ? path.join(rootDir, '.venv', 'Scripts', 'uvicorn.exe')
  : path.join(rootDir, '.venv', 'bin', 'uvicorn');
const backendExe = fs.existsSync(venvUvicorn) ? venvUvicorn : 'uvicorn';

const localViteBin = isWin
  ? path.join(rootDir, 'node_modules', '.bin', 'vite.cmd')
  : path.join(rootDir, 'node_modules', '.bin', 'vite');

function checkHttpReady(host, port, urlPath = '/') {
  return new Promise((resolve) => {
    const req = http.get(
      { host, port, path: urlPath, timeout: 1200 },
      (res) => {
        res.resume();
        resolve(res.statusCode !== undefined && res.statusCode < 500);
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function openBrowser(url) {
  try {
    if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else if (isWin) {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (err) {
    console.warn(`Could not auto-open browser (${err.message}). Please open ${url} manually.`);
  }
}

async function waitUntilReady(timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const [bReady, fReady] = await Promise.all([
      checkHttpReady(BACKEND_HOST, BACKEND_PORT, '/api/health'),
      checkHttpReady(FRONTEND_HOST, FRONTEND_PORT, '/'),
    ]);
    if (bReady && fReady) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

const [backendUp, frontendUp] = await Promise.all([
  checkHttpReady(BACKEND_HOST, BACKEND_PORT, '/api/health'),
  checkHttpReady(FRONTEND_HOST, FRONTEND_PORT, '/'),
]);

if (backendUp && frontendUp) {
  console.log(`Melody Lab 已在运行中 (already running at ${APP_URL})，正在打开浏览器...`);
  openBrowser(APP_URL);
  process.exit(0);
}

console.log('==========================================================');
console.log('  Melody Lab V5 — 一键启动 / One-Click Launcher');
console.log(`  Backend : http://127.0.0.1:${BACKEND_PORT} (${backendUp ? 'already running' : 'starting'})`);
console.log(`  Frontend: ${APP_URL} (${frontendUp ? 'already running' : 'starting'})`);
console.log('  关闭此窗口或按 Ctrl+C 即可停止本次启动的服务。');
console.log('==========================================================');

const children = [];

if (!backendUp) {
  const backend = spawn(
    backendExe,
    ['backend.main:app', '--port', String(BACKEND_PORT), '--reload', '--reload-dir', 'backend'],
    { cwd: rootDir, stdio: 'inherit' }
  );
  children.push({ name: 'Backend', proc: backend });
}

if (!frontendUp) {
  const frontendCmd = fs.existsSync(localViteBin) ? localViteBin : 'npx';
  const frontendArgs = fs.existsSync(localViteBin)
    ? ['--port', String(FRONTEND_PORT), '--strictPort']
    : ['vite', '--port', String(FRONTEND_PORT), '--strictPort'];
  const frontend = spawn(frontendCmd, frontendArgs, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: isWin,
  });
  children.push({ name: 'Frontend', proc: frontend });
}

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const { proc } of children) {
    if (!proc.killed) {
      proc.kill('SIGTERM');
    }
  }
  setTimeout(() => process.exit(code), 250);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
process.on('SIGHUP', () => shutdown(0));

for (const { name, proc } of children) {
  proc.on('error', (err) => {
    console.error(`[${name}] failed to start: ${err.message}`);
    shutdown(1);
  });
  proc.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`[${name}] exited with code ${code ?? 1}`);
      shutdown(code ?? 1);
    }
  });
}

waitUntilReady(25000).then((ok) => {
  if (shuttingDown) return;
  if (ok) {
    console.log(`\n✓ Melody Lab 已就绪，正在打开浏览器: ${APP_URL}\n`);
  } else {
    console.log(`\n⚠ 服务启动时间较长，尝试打开浏览器: ${APP_URL} (若未就绪请稍候刷新)\n`);
  }
  openBrowser(APP_URL);
});
