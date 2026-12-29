// Stand-in.
export function create(os) {
  return {
    async setUp() {
      for (const id of ['terminal', 'hello', 'sheep', 'notes']) if (!os.records.get('apps', id)) os.records.add('apps', { id, name: id });
    },
  };
}
