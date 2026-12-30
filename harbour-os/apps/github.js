// Built from canon/harbour-os/apps.md, "The store", and settings.md, "GitHub": what GitHub says about a project.
// The files themselves come with our own `git`, inside the runtime.

import { problem } from './errors.js';
import { canStart, nativeOnly } from './facts.js';

const API = 'https://api.github.com';

async function ask(path, token, signal) {
  try {
    const limit = AbortSignal.timeout(15_000);
    const answer = await fetch(`${API}/${path}`, {
      headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
    return { status: answer.status, body: answer.ok ? await answer.json() : null };
  } catch {
    if (signal?.aborted) throw problem('ended', 'Nobody is waiting for this any more.');
    return { status: 0, body: null };
  }
}

// GitHub names it in units of 1024 bytes. An empty or brand new one has 0, which says nothing.
const sizeFrom = (project) => (project?.size > 0 ? project.size * 1024 : undefined);

/** How large GitHub says that a project is, in bytes, or nothing if it doesn't say. */
export async function sizeOnGitHub(name, token) {
  return sizeFrom((await ask(`repos/${name}`, token)).body);
}

/** Whether a project can be started as an app, as far as can be told without its files. Null when GitHub doesn't say. */
export async function canBeApp(name, token) {
  const top = await ask(`repos/${name}/contents/`, token);
  if (top.status === 404) return false; // an empty one
  if (!Array.isArray(top.body)) return null;
  const files = top.body.map((one) => one.name);
  if (!files.includes('package.json')) return files.includes('index.html');
  const pkg = readPackage((await ask(`repos/${name}/contents/package.json`, token)).body);
  return Boolean(pkg && canStart(pkg, 'github') && !nativeOnly(pkg));
}

function readPackage(file) {
  try {
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content.replace(/\s/g, '')), (c) => c.charCodeAt(0))));
  } catch {
    return null; // It may have none, or not a proper one. That is said when the files are here.
  }
}

/**
 * @param {{ name: string, ref?: string }} source
 * @param {string | null} token the person's, used only when the project can't be seen without it
 * @returns {Promise<{ private: boolean | null, commit: string | null, pkg: object | null, size?: number }>} `null` for what couldn't be found out.
 *   `size` is in bytes
 */
export async function lookAt(source, token, signal) {
  const { name, ref } = source;
  let used = null;
  let project = await ask(`repos/${name}`, null, signal);
  // 403 and 429: an address may ask only 60 times an hour without a token.
  if (project.status !== 200 && token) {
    const again = await ask(`repos/${name}`, token, signal);
    if (again.status !== 401) {
      project = again;
      used = token;
    }
  }
  if (project.status === 404) {
    throw problem('not_found', token
      ? `GitHub has no project ${name} that your account can see here. If it is a private one, it has to be among the projects you chose.`
      : `GitHub has no public project ${name}. If it is a private one, connect your GitHub account first.`, { github: token ? 'choose' : 'connect' });
  }
  if (project.status !== 200) return { private: null, commit: null, pkg: null };
  const [head, file] = await Promise.all([
    ask(`repos/${name}/commits/${encodeURIComponent(ref ?? project.body.default_branch)}`, used, signal),
    ask(`repos/${name}/contents/package.json${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`, used, signal),
  ]);
  if (ref && (head.status === 404 || head.status === 422)) throw problem('not_found', `The project ${name} on GitHub has no branch, tag or commit called ${ref}.`);
  return { private: project.body.private === true, commit: head.body?.sha ?? null, pkg: readPackage(file.body), size: sizeFrom(project.body) };
}
