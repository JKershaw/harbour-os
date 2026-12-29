// The fields, in the order they are reached. Built from canon/harbour-os/apps/sheep.md, "The fields".
// Places are in a view 280 wide and 210 high. The pen is always on the right, behind the fence.

/**
 * @typedef {object} Field
 * @property {string} id  never changed, because the best days are kept under it
 * @property {string} name
 * @property {string} about  what is new here
 * @property {number} dark  seconds until it is dark, or Infinity
 * @property {number} gate  how far down the gate is
 * @property {{x: number, y: number, count: number, stubborn?: number}[]} flocks  where the sheep start
 * @property {{x: number, y: number}} dog  where the dog starts
 * @property {{x: number, ford: number}} [stream]  runs from top to bottom at x, with stones to cross at ford
 * @property {{x: number, y: number}} [wind]  how hard a gust pushes
 */

/** @type {Field[]} */
export const fields = [
  { id: 'first-field', name: 'First field', about: 'Three sheep, and time to learn', dark: 150, gate: 105, flocks: [{ x: 72, y: 96, count: 3 }], dog: { x: 116, y: 162 } },
  { id: 'long-meadow', name: 'Long meadow', about: 'Two more sheep', dark: 120, gate: 62, flocks: [{ x: 62, y: 146, count: 5 }], dog: { x: 160, y: 172 } },
  { id: 'the-stream', name: 'The stream', about: 'Sheep don’t like wet feet. There are stones to cross on', dark: 120, gate: 100, stream: { x: 142, ford: 96 }, flocks: [{ x: 66, y: 72, count: 5 }], dog: { x: 90, y: 165 } },
  { id: 'old-moss', name: 'Old Moss', about: 'One of them is stubborn', dark: 120, gate: 140, flocks: [{ x: 90, y: 70, count: 5 }, { x: 140, y: 150, count: 1, stubborn: 1 }], dog: { x: 190, y: 60 } },
  { id: 'windy-hill', name: 'Windy hill', about: 'Gusts blow them down the hill', dark: 120, gate: 70, wind: { x: -3, y: 8 }, flocks: [{ x: 84, y: 90, count: 7 }], dog: { x: 40, y: 40 } },
  { id: 'two-flocks', name: 'Two flocks', about: 'They aren’t speaking to each other', dark: 130, gate: 105, flocks: [{ x: 70, y: 52, count: 4 }, { x: 86, y: 166, count: 4 }], dog: { x: 180, y: 105 } },
  { id: 'water-meadow', name: 'Water meadow', about: 'A stream, and Moss has a friend', dark: 135, gate: 72, stream: { x: 158, ford: 92 }, flocks: [{ x: 70, y: 130, count: 7 }, { x: 110, y: 60, count: 2, stubborn: 2 }], dog: { x: 40, y: 60 } },
  { id: 'last-light', name: 'Last light', about: 'Twelve sheep, a stream, some wind, and Moss', dark: 180, gate: 125, stream: { x: 128, ford: 112 }, wind: { x: 2, y: -7 }, flocks: [{ x: 60, y: 60, count: 6 }, { x: 72, y: 158, count: 6, stubborn: 1 }], dog: { x: 100, y: 110 } },
];

export const openCounts = [5, 7, 10, 15];

/** @returns {Field[]} */
export const openFields = openCounts.map((count) => ({
  id: `open-${count}`,
  name: `Open field, ${count} sheep`,
  about: 'It never gets dark',
  dark: Infinity,
  gate: 105,
  flocks: count > 7
    ? [{ x: 74, y: 70, count: Math.ceil(count / 2) }, { x: 96, y: 146, count: Math.floor(count / 2) }]
    : [{ x: 90, y: 110, count }],
  dog: { x: 170, y: 50 },
}));

export const allFields = [...fields, ...openFields];
export const fieldById = (id) => allFields.find((field) => field.id === id) || fields[0];
export const sheepIn = (field) => field.flocks.reduce((sum, flock) => sum + flock.count, 0);
