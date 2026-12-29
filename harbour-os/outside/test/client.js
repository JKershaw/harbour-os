// A stand-in for the AI program: starts the bridge and talks MCP with it.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const BRIDGE = fileURLToPath(new URL('../harbour-bridge.mjs', import.meta.url));

/** A copy of the file as a server at `address` hands it out. */
export function servedFrom(address) {
  const folder = mkdtempSync(join(tmpdir(), 'bridge-'));
  const file = join(folder, 'harbour-bridge.mjs');
  writeFileSync(file, readFileSync(BRIDGE, 'utf8').replace('__HARBOUR_ADDRESS__', new URL(address).origin));
  return { file, remove: () => rmSync(folder, { recursive: true }) };
}

export function aiProgram({ port, name = 'claude-code', initialize = true, file = BRIDGE } = {}) {
  const child = spawn(process.execPath, [file], { env: { ...process.env, ...(port ? { HARBOUR_BRIDGE_PORT: String(port) } : {}) } });
  const waiting = new Map();
  const notes = [];
  const out = [];
  let stderr = '';
  let next = 0;
  child.stderr.on('data', (d) => { stderr += d; });
  createInterface({ input: child.stdout }).on('line', (line) => {
    out.push(line);
    const message = JSON.parse(line);
    if (message.id === undefined) notes.push(message.method);
    else waiting.get(message.id)?.(message);
  });
  const post = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const request = (method, params) => {
    const id = ++next;
    const answer = new Promise((resolve) => waiting.set(id, resolve));
    post({ id, method, params });
    return Object.assign(answer, { id });
  };
  const program = {
    child,
    notes,
    out,
    stderr: () => stderr,
    post,
    request,
    async initialize(as = name) {
      const answer = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: as, version: '1' } });
      post({ method: 'notifications/initialized' });
      return answer.result;
    },
    tools: async () => (await request('tools/list')).result.tools,
    /** Calls a tool and gives `{ answer, isError }`. */
    async call(tool, input) {
      const { result } = await request('tools/call', { name: tool, arguments: input });
      return { answer: JSON.parse(result.content[0].text), isError: result.isError };
    },
    end() {
      child.stdin.end();
      return new Promise((resolve) => (child.exitCode === null ? child.once('exit', resolve) : resolve()));
    },
  };
  program.ready = initialize ? program.initialize() : Promise.resolve();
  return program;
}
