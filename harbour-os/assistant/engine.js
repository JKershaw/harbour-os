// Built from canon/packs/browser-ai.md and canon/harbour-os/controls/assistant.md, "The small one in this browser":
// the library, downloading a model, starting it, and giving its memory and space back.

const LIBRARY = '/small-ai/web-llm.js';
const IDLE = 10 * 60 * 1000;
const MODELS = { tiny: 'Qwen3-0.6B', small: 'Qwen3-1.7B', better: 'Qwen3-4B' };

export const modelId = (size, f16) => `${MODELS[size]}-q4f${f16 ? 16 : 32}_1-MLC`;

/** `{ ok, f16, webgpu }`: whether this browser has WebGPU and finds a graphics card. */
export async function graphics() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    return { ok: Boolean(adapter), f16: Boolean(adapter?.features?.has('shader-f16')), webgpu: Boolean(navigator.gpu) };
  } catch {
    return { ok: false, f16: false, webgpu: true };
  }
}

async function library() {
  try {
    // An address made at run time, so that no build pulls seven megabytes into the desktop.
    return await import(new URL(LIBRARY, location.href).href);
  } catch (error) {
    console.error(error);
    throw new Error('The library for the small AI could not be loaded.');
  }
}

export function createEngines() {
  let engine = null;
  let size = null;
  let loading = null; // { size, promise, cancel }
  let timer = null;
  const listeners = new Set();
  let progress = null; // { size, part, text } while something is being loaded

  const tell = () => { for (const fn of [...listeners]) fn(); };

  function release() {
    clearTimeout(timer);
    const old = engine;
    engine = size = null;
    if (old) Promise.resolve(old.unload?.()).catch(() => {});
  }

  /** The engine for a size, downloading what isn't there. */
  function start(wanted) {
    clearTimeout(timer);
    if (engine && size === wanted) return Promise.resolve(engine);
    if (loading?.size === wanted) return loading.promise;
    loading?.cancel();
    release();
    const job = { size: wanted, cancelled: false, made: null };
    let gaveUp;
    const cancelled = new Promise((_, reject) => { gaveUp = reject; });
    job.cancel = () => {
      job.cancelled = true;
      Promise.resolve(job.made?.unload?.()).catch(() => {});
      if (loading === job) { loading = progress = null; tell(); }
      gaveUp(Object.assign(new Error('Cancelled'), { cancelled: true }));
    };
    const work = (async () => {
      const card = await graphics();
      if (!card.ok) throw new Error('This browser or this computer can’t run it. Chrome or Edge on a newer computer can.');
      const lib = await library();
      const id = modelId(wanted, card.f16);
      const config = {
        initProgressCallback: (p) => {
          if (job.cancelled) return;
          progress = { size: wanted, part: Math.max(0, Math.min(1, p.progress ?? 0)), text: p.text ?? '' };
          tell();
        },
      };
      if (job.cancelled) return null;
      // With the engine in hand before it loads, Cancel can stop the download.
      if (lib.MLCEngine) {
        job.made = new lib.MLCEngine(config);
        await job.made.reload(id);
      } else job.made = await lib.CreateMLCEngine(id, config);
      if (job.cancelled) {
        Promise.resolve(job.made?.unload?.()).catch(() => {});
        return null;
      }
      engine = job.made;
      size = wanted;
      loading = progress = null;
      navigator.storage?.persist?.().catch(() => {});
      tell();
      return engine;
    })();
    job.promise = Promise.race([work, cancelled]).catch((error) => {
      if (loading === job) { loading = progress = null; tell(); }
      throw error instanceof Error ? error : new Error(String(error));
    });
    job.promise.catch(() => {});
    loading = job;
    progress = { size: wanted, part: 0, text: '' };
    tell();
    return job.promise;
  }

  return {
    start,
    release,
    get progress() { return progress; },
    cancel: () => loading?.cancel(),
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** Ten minutes after the last question its memory is given back. */
    rest() {
      clearTimeout(timer);
      timer = setTimeout(release, IDLE);
    },
    busy: () => clearTimeout(timer),
    async downloaded(wanted) {
      try {
        const card = await graphics();
        return await (await library()).hasModelInCache(modelId(wanted, card.f16));
      } catch {
        return false;
      }
    },
    /** Whether the browser still keeps anything of a model. It reads no file and loads no library. */
    async kept() {
      try {
        return (await caches.keys()).some((n) => n.startsWith('webllm/'));
      } catch {
        return false;
      }
    },
    /** How many bytes of models are kept. */
    async space() {
      let bytes = 0;
      try {
        for (const name of (await caches.keys()).filter((n) => n.startsWith('webllm/'))) {
          const cache = await caches.open(name);
          for (const request of await cache.keys()) {
            const response = await cache.match(request);
            bytes += Number(response.headers.get('content-length')) || (await response.blob()).size;
          }
        }
      } catch (error) { console.error(error); }
      return bytes;
    },
    /** Gives all of the space back, also what an unfinished download left. */
    async remove({ had = false } = {}) {
      loading?.cancel();
      release();
      const kept = async () => ((await globalThis.caches?.keys()) ?? []).filter((n) => n.startsWith('webllm/'));
      try {
        if (!had && !(await kept()).length) return;
        const lib = await library();
        for (const wanted of Object.keys(MODELS)) {
          for (const f16 of [true, false]) await lib.deleteModelAllInfoInCache(modelId(wanted, f16)).catch(() => {});
        }
      } catch { /* without the library, the caches below are all there is */ }
      for (const name of await kept()) await caches.delete(name);
      tell();
    },
  };
}
