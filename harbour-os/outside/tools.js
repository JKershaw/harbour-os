// Built from canon/harbour-os/controls/outside.md: what an AI outside is offered, and how long it may wait.
// Decisions only, so it can be tried in plain Node.

/** AI programs give up on a tool after a minute, so from outside nothing waits longer than this. */
export const LONGEST = 50;

const SECONDS = {
  wait: 'How long to wait, in seconds. 30 if not given, and never more than 50: to wait longer, ask again.',
  run: 'How many seconds to wait for it to end. 0 if not given, and never more than 50: for longer, use wait.',
  install: 'How many seconds to wait until it is installed. 50 if not given, and never more than 50: the installing goes on, and asking for the same source again carries on waiting.',
};

/** The actions as tools: `{ name, description, input }`. `answer` only for an AI that may answer. */
export function toolsFor(actions, mayAnswer) {
  return actions
    .filter((action) => mayAnswer || action.name !== 'answer')
    .map(({ name, description, input }) => {
      const seconds = input?.properties?.seconds;
      if (!seconds) return { name, description, input: input ?? { type: 'object', properties: {} } };
      const { maximum, default: given, ...rest } = seconds;
      const said = {
        ...rest,
        description: Object.hasOwn(SECONDS, name) ? SECONDS[name] : 'How many seconds to wait. Never more than 50.',
        ...(typeof given === 'number' ? { default: Math.min(given, LONGEST) } : {}),
      };
      return { name, description, input: { ...input, properties: { ...input.properties, seconds: said } } };
    });
}

/** The input with its waiting time cut to what is allowed from outside. */
export function inputFor(action, input) {
  const seconds = action?.input?.properties?.seconds;
  if (!seconds) return input;
  const asked = input?.seconds;
  if (asked === undefined || asked === null) {
    const otherwise = seconds.default > LONGEST || action.name === 'install';
    return otherwise ? { ...input, seconds: LONGEST } : input;
  }
  // Anything that isn't a number is left for Controls to refuse.
  return typeof asked === 'number' && asked > LONGEST ? { ...input, seconds: LONGEST } : input;
}
