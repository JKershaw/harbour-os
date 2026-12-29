// The whistles and the small sounds, all made in code. Built from canon/harbour-os/apps/sheep.md, "The whistles".
// A browser lets a page make a sound only after the person has pressed something, so it is set up at the first one.
import { AWAY, COME_BYE, WALK_UP } from '../game/round.js';

/** Each piece: from one pitch to another, when it starts and how long it lasts. */
const whistles = {
  [COME_BYE]: [[1500, 1900, 0, 0.16], [1900, 1680, 0.18, 0.3]],
  [AWAY]: [[1050, 900, 0, 0.18], [900, 1180, 0.2, 0.3]],
  [WALK_UP]: [[2250, 2450, 0, 0.12]],
};

export function createSound() {
  let audio = null;
  let on = true;

  function ready() {
    if (!on) return null;
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      return audio;
    } catch {
      return null; // No sound here, and the game is fine without.
    }
  }

  function tone(from, to, start, long, { loud = 0.05, kind = 'sine', wobble = 0 } = {}) {
    const box = ready();
    if (!box) return;
    const begin = box.currentTime + start + 0.01;
    const voice = box.createOscillator();
    const volume = box.createGain();
    voice.type = kind;
    voice.frequency.setValueAtTime(from, begin);
    voice.frequency.exponentialRampToValueAtTime(to, begin + long);
    volume.gain.setValueAtTime(0, begin);
    volume.gain.linearRampToValueAtTime(loud, begin + Math.min(0.03, long / 4));
    volume.gain.setValueAtTime(loud, begin + long * 0.6);
    volume.gain.linearRampToValueAtTime(0, begin + long);
    if (wobble) {
      const shake = box.createOscillator();
      const deep = box.createGain();
      shake.frequency.value = wobble;
      deep.gain.value = from * 0.05;
      shake.connect(deep).connect(voice.frequency);
      shake.start(begin);
      shake.stop(begin + long);
    }
    voice.connect(volume).connect(box.destination);
    voice.start(begin);
    voice.stop(begin + long + 0.02);
  }

  return {
    whistle: (name) => whistles[name].forEach((piece) => tone(...piece)),
    /** A small "baa", a little different each time. */
    home(count) {
      const pitch = 330 + (count % 4) * 38;
      tone(pitch, pitch * 0.86, 0, 0.34, { kind: 'triangle', loud: 0.09, wobble: 17 });
    },
    won: () => [523, 659, 784, 659, 1047].forEach((pitch, i) => tone(pitch, pitch, 0.35 + i * 0.15, i === 4 ? 0.55 : 0.17, { kind: 'triangle', loud: 0.08 })),
    dark: () => [392, 330, 262].forEach((pitch, i) => tone(pitch, pitch, i * 0.32, 0.45, { loud: 0.06 })),
    set(value) {
      on = value;
      if (!on) audio?.suspend().catch(() => {});
    },
    rest: () => { audio?.suspend().catch(() => {}); },
  };
}
