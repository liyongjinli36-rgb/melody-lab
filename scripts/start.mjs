import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const uvicornBin = path.join(rootDir, '.venv', 'bin', 'uvicorn');
const backendExe = fs.existsSync(uvicornBin) ? uvicornBin : 'uvicorn';

console.log('Starting Melody Lab MIR Backend (port 8000) & Frontend (port 5173)...');

const backend = spawn(
  backendExe,
  ['backend.main:app', '--port', '8000', '--reload', '--reload-dir', 'backend'],
  { cwd: rootDir, stdio: 'inherit' }
);

const frontend = spawn(
  'npx',
  ['vite', '--port', '5173', '--open'],
  { cwd: rootDir, stdio: 'inherit', shell: process.platform === 'win32' }
);

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (!backend.killed) backend.kill('SIGTERM');
  if (!frontend.killed) frontend.kill('SIGTERM');
  setTimeout(() => process.exit(code), 200);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

backend.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`Backend exited with code ${code ?? 1}`);
    shutdown(code ?? 1);
  }
});

frontend.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`Frontend exited with code ${code ?? 1}`);
    shutdown(code ?? 1);
  }
});
