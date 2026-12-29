// Stand-in: no secrets, no account.
export function create() {
  return {
    hide: (text) => text, async allow() {}, async ask() { return { allow: false }; },
    secrets: { async names() { return []; }, async get() {}, async set() {}, async remove() {}, async drop() {}, async clear() {} },
    github: { state: () => ({ account: null, app: false }), on: () => () => {}, async connect() {}, async useToken() {}, async disconnect() {}, async projects() { return []; } },
  };
}
