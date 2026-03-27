const { spawn } = require('child_process');
const path = require('path');

const nextPath = path.join(__dirname, '../../node_modules/.bin/next');
const proc = spawn(nextPath, ['dev', '-p', '3000'], {
  cwd: path.join(__dirname, '../..'),
  stdio: 'inherit'
});

proc.on('exit', (code) => {
  console.log('Next.js exited with code:', code);
  process.exit(code);
});
