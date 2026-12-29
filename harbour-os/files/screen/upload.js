// Built from canon/harbour-os/files.md ("The Files screen"). What is dragged in from the real computer.

/** Must be called while the drop is still going on. @returns {Promise<{ path: string, file?: File }[]>} folders have no `file` */
export function dropped(transfer) {
  const entries = [...transfer.items].filter((one) => one.kind === 'file').map((one) => one.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return Promise.resolve([...transfer.files].map((file) => ({ path: file.name, file })));
  const out = [];
  const walk = async (entry, under) => {
    const path = under + entry.name;
    if (entry.isFile) { out.push({ path, file: await new Promise((done, fail) => entry.file(done, fail)) }); return; }
    out.push({ path });
    const reader = entry.createReader();
    for (;;) {
      const some = await new Promise((done, fail) => reader.readEntries(done, fail)); // it gives 100 at a time
      if (!some.length) break;
      for (const one of some) await walk(one, `${path}/`);
    }
  };
  return (async () => { for (const entry of entries) await walk(entry, ''); return out; })();
}
