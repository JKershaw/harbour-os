// `node try/start.js`: Harbour OS with this Stack in it, on PORT or 3000. The page is at /stack.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { assemble } from './assemble.js';

const into = await assemble(process.env.DATA_DIR ? path.join(process.env.DATA_DIR, 'harbour-os') : undefined);
const server = spawn(process.execPath, ['server.js'], { cwd: into, stdio: 'inherit' });
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
