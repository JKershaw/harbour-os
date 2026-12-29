// Built from canon/harbour-os/settings/github.md, "What git may do", and canon/parts.md (`git()`, `takeBack`): what the
// person has said yes to, project by project.
//
// Kept in the workspace, as the value `git`:
//   { "mark": TEXT, "account": NAME, "list": [{ "project": "OWNER/NAME", "send": true or false }] }
// A workspace can come from a file that somebody else made. So the list counts only with the `mark` that this browser
// keeps beside its secrets, and for the account that it was said about.

const NAME = 'git';
const PART = /^(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/;

/** `OWNER/NAME`, or nothing if it isn't the name of a project. */
export function projectOf(text) {
  const parts = String(text ?? '').split('/');
  return parts.length === 2 && parts.every((one) => PART.test(one)) ? parts.join('/') : null;
}
/** GitHub doesn't tell capitals from small letters. */
export const sameProject = (one, other) => one.toLowerCase() === other.toLowerCase();

export function createGrants(os, store) {
  function list() {
    const kept = os.records.value?.(NAME);
    if (!kept || kept.mark !== store.mark() || kept.account !== store.about().account) return [];
    return kept.list.map((one) => ({ ...one }));
  }

  function keep(next) {
    os.records.setValue(NAME, { mark: store.mark({ make: true }), account: store.about().account, list: next });
  }

  const find = (project) => list().find((one) => sameProject(one.project, project));

  return {
    list,
    /** Whether `git` may, without a question. Gives what was allowed, or nothing. */
    covering(project, send) {
      const found = find(project);
      return found && (found.send || !send) ? found : undefined;
    },
    /** A yes to sending is one for reading as well, and a yes to reading takes nothing away. */
    add(project, send) {
      const before = find(project);
      keep([...list().filter((one) => !sameProject(one.project, project)), { project, send: send || Boolean(before?.send) }]);
    },
    remove(project) {
      if (find(project)) keep(list().filter((one) => !sameProject(one.project, project)));
    },
    clear() {
      if (os.records.value?.(NAME)) os.records.setValue(NAME, undefined);
    },
  };
}
