// Built from canon/harbour-os/controls/arriving.md, "An AI in the browser itself": the actions as tools of WebMCP.

/**
 * Registers each action as a tool, where the browser has `document.modelContext`. `run(name, input, { signal })` does
 * one. Where there is none, or it says no, nothing changes and nothing is said.
 */
export function offerTools(actions, run) {
  for (const { name, description, input, changes } of actions) {
    try {
      const registered = globalThis.document?.modelContext?.registerTool({
        name,
        description,
        inputSchema: input,
        annotations: { readOnlyHint: !changes },
        execute: (given, more) => run(name, given, { signal: more?.signal instanceof AbortSignal ? more.signal : undefined }),
      });
      // Some browsers answer with a promise.
      registered?.then?.(undefined, () => {});
    } catch { /* refused */ }
  }
}
