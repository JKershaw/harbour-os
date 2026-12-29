// Built from canon/parts.md: what fails is an `Error` with a `code` from Controls and a `message` for the person.

export const failure = (code, message) => Object.assign(new Error(message), { code });
