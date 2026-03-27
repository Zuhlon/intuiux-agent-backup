const { spawn } = require('child_process');
const path = require('path');

console.log('Starting Next.js server...');

const nextPath = path.join(__dirname, '../../node_modules/.bin/next');
const proc = spawn('node', [nextPath, 'dev', '-p', '3000'], {
  cwd: path.join(__dirname, '../..'),
  stdio: 'inherit',
  shell: true
});

proc.on('exit', (code) => {
  console.log('Next.js exited with code:', code);
  process.exit(code);
});

process.on('SIGTERM', () => {
  proc.kill();
  process.exit(0);
});
