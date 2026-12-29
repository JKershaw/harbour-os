// Built from canon/harbour-os/controls.md: what an answer looks like when something goes wrong.

export const CODES = ['bad_input', 'not_found', 'not_ready', 'not_allowed', 'waiting', 'ended', 'timed_out', 'failed'];

/** An Error that becomes `{ ok: false, code, message }`. */
export const trouble = (code, message) => Object.assign(new Error(message), { code });

/** The answer for anything that was thrown. Other fields of the Error, such as `question`, go along. */
export function answerFor(error) {
  const { code, message, stack, name, cause, ok, ...more } = error && typeof error === 'object' ? { ...error, code: error.code, message: error.message } : { message: String(error ?? '') };
  return { ...more, ok: false, code: CODES.includes(code) ? code : 'failed', message: message || 'It didn\'t work, and nothing said why.' };
}

/** "`a`, `b` and 3 more" */
export function some(list, most = 30) {
  const shown = list.slice(0, most).join(', ');
  return list.length > most ? `${shown} and ${list.length - most} more` : shown;
}
