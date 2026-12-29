// The rules for the best days and for what is remembered. The page and the server both use them.
// Built from canon/harbour-os/apps/sheep.md, "The best days".
import { allFields, fields } from './fields.js';
import { dogs } from './dogs.js';

export const modes = ['whistle', 'lead'];
export const KEPT = 5;

/** Three letters, in any alphabet, as capitals. Gives '' for anything else. */
export function cleanLetters(text) {
  const letters = [...String(text ?? '').normalize('NFC').toLocaleUpperCase('en')].filter((one) => /\p{L}/u.test(one));
  return letters.length === 3 ? letters.join('') : '';
}

/** @returns {{letters: string, dog: string, seconds: number, on: string} | null} */
export function cleanDay(day) {
  if (!day || typeof day !== 'object') return null;
  const letters = cleanLetters(day.letters);
  const seconds = Math.round(day.seconds * 10) / 10;
  if (!letters || !(seconds > 0 && seconds < 86_400) || !dogs.some((dog) => dog.id === day.dog)) return null;
  const on = /^\d{4}-\d{2}-\d{2}$/.test(day.on) ? day.on : '';
  return { letters, dog: day.dog, seconds, on };
}

/** Whatever was in the file, made safe to show. */
export function cleanBest(given) {
  const best = {};
  for (const mode of modes) {
    best[mode] = {};
    for (const { id } of allFields) {
      const list = given?.[mode]?.[id];
      if (!Array.isArray(list)) continue;
      best[mode][id] = list.map(cleanDay).filter(Boolean).sort((a, b) => a.seconds - b.seconds).slice(0, KEPT);
    }
  }
  return best;
}

/** Which place a time would get: 1 to 5, or 0. An equal time that was there first stays in front. */
export function placeFor(best, mode, field, seconds) {
  const list = best[mode]?.[field] || [];
  const rounded = Math.round(seconds * 10) / 10;
  const place = list.filter((day) => day.seconds <= rounded).length + 1;
  return place <= KEPT ? place : 0;
}

export function addDay(best, mode, field, day) {
  if (!modes.includes(mode) || !allFields.some(({ id }) => id === field)) {
    throw Object.assign(new Error('There is no such field.'), { status: 400 });
  }
  const place = placeFor(best, mode, field, day.seconds);
  if (!place) return { best, place };
  const list = [...(best[mode][field] || [])];
  list.splice(place - 1, 0, day);
  return { best: { ...best, [mode]: { ...best[mode], [field]: list.slice(0, KEPT) } }, place };
}

/** `reached` counts the fields that can be played. */
export function cleanRemembered(given) {
  const reached = Math.trunc(Number(given?.reached)) || 1;
  return {
    sound: given?.sound !== false,
    dog: dogs.some((dog) => dog.id === given?.dog) ? given.dog : dogs[0].id,
    mode: modes.includes(given?.mode) ? given.mode : 'whistle',
    letters: cleanLetters(given?.letters),
    field: allFields.some(({ id }) => id === given?.field) ? given.field : '',
    reached: Math.min(fields.length, Math.max(1, reached)),
  };
}

/** 72.34 becomes "1:12.3". */
export function showTime(seconds) {
  const tenths = Math.round(seconds * 10);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
}
