// Built from canon/harbour-os/controls.md: what fails is an Error with a `code` for programs and a `message` for people.

/**
 * @param {'bad_input'|'not_found'|'not_ready'|'not_allowed'|'waiting'|'ended'|'timed_out'|'failed'} code
 * @param {string} message one or two sentences a person can read
 * @param {object} [more] other fields for the answer
 */
export const problem = (code, message, more = {}) => Object.assign(new Error(message), { code, ...more });

/** What went wrong, as a sentence, whatever was thrown. */
export const sentence = (error) => {
  const text = String(error?.message ?? error ?? '').trim() || 'Something went wrong, and nothing says what';
  return /[.!?]$/.test(text) ? text : `${text}.`;
};
