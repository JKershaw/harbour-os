# Plain JavaScript

Modern JavaScript without a framework, with as few libraries as the job allows.

- Modules use `import` and `export`. Built-in Node modules are written `node:fs`. `const` where it can be, `let` where it can't.
- No TypeScript and no user interface framework. Types that matter are written as JSDoc comments.
- A library is worth having when writing it again would take days, such as a terminal or git. Exact versions are written down.
- Files are small and named after what they do. Each starts with a comment that names the page it was built from.
- Decisions are kept apart from the screen and from the runtime, so that they can be tested with plain Node in milliseconds.
- Phones and many laptops draw two or three dots for each pixel. Try it with both, because a canvas that is wrong there shows a corner of the picture, or nothing.
- `npm test` runs the quick tests. `npm run test:browser` runs the ones that need a real browser.
