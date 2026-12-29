// Draws the field and everybody in it on a canvas. Built from canon/harbour-os/apps/sheep.md.
// The view is 280 by 210. In a tall window it is turned a quarter, so the pen is at the top. Clockwise stays clockwise.
import { FORD_HALF, GATE_HALF, GRASS, PEN, streamAt, STREAM_HALF, VIEW, chance } from '../game/round.js';
import { drawDog, drawSheep, drawShepherd } from './animals.js';
import { palettes } from './palette.js';

/** Colour laid over the day, by how much of it has gone. */
const evening = [[0, 255, 255, 255], [0.5, 255, 255, 255], [0.75, 255, 226, 186], [0.92, 214, 176, 190], [1, 150, 146, 196], [1.2, 100, 110, 152]];

function dusk(part) {
  let i = 1;
  while (i < evening.length - 1 && evening[i][0] < part) i += 1;
  const [from, to] = [evening[i - 1], evening[i]];
  const share = Math.min(1, Math.max(0, (part - from[0]) / (to[0] - from[0])));
  return [1, 2, 3].map((k) => from[k] + (to[k] - from[k]) * share);
}

export function createScene(canvas) {
  const c = canvas.getContext('2d');
  const ground = document.createElement('canvas');
  let groundFor = '';
  let look = 'light';
  let size = { width: 0, height: 0, sharp: 1 };
  let place = { turned: false, scale: 1, x: 0, y: 0 };
  /** What the drawing remembers between two pictures: steps taken, and which way each one faces. */
  let looks = new WeakMap();
  let notes = [];

  const toScreen = (x, y) => (place.turned
    ? [place.x + y * place.scale, place.y + (VIEW.width - x) * place.scale]
    : [place.x + x * place.scale, place.y + y * place.scale]);

  function toField(sx, sy) {
    const a = (sx - place.x) / place.scale;
    const b = (sy - place.y) / place.scale;
    return place.turned ? { x: VIEW.width - b, y: a } : { x: a, y: b };
  }

  /** A direction on the screen, as one in the field. */
  const wayToField = (x, y) => (place.turned ? { x: -y, y: x } : { x, y });

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    const sharp = Math.min(3, window.devicePixelRatio || 1);
    size = { width, height, sharp };
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(height * sharp);
    const flat = Math.min(width / VIEW.width, height / VIEW.height);
    const tall = Math.min(width / VIEW.height, height / VIEW.width);
    const turned = tall > flat;
    const scale = turned ? tall : flat;
    place = {
      turned,
      scale,
      x: (width - (turned ? VIEW.height : VIEW.width) * scale) / 2,
      y: (height - (turned ? VIEW.width : VIEW.height) * scale) / 2,
    };
    groundFor = '';
  }

  // ---- what doesn't move ----

  function pathOf(g, points, close) {
    g.beginPath();
    points.forEach(([x, y], i) => {
      const [sx, sy] = toScreen(x, y);
      if (i) g.lineTo(sx, sy);
      else g.moveTo(sx, sy);
    });
    if (close) g.closePath();
  }

  function rect(g, left, top, right, bottom, colour, round = 0) {
    const [ax, ay] = toScreen(left, top);
    const [bx, by] = toScreen(right, bottom);
    g.fillStyle = colour;
    g.beginPath();
    g.roundRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay), round * place.scale);
    g.fill();
  }

  function drawGround(field, p) {
    const s = place.scale;
    ground.width = canvas.width;
    ground.height = canvas.height;
    const g = ground.getContext('2d');
    g.setTransform(size.sharp, 0, 0, size.sharp, 0, 0);
    g.fillStyle = p.outside;
    g.fillRect(0, 0, size.width, size.height);
    const random = chance([...field.id].reduce((sum, one) => sum * 31 + one.charCodeAt(0), 7));

    rect(g, GRASS.left, GRASS.top, GRASS.right, GRASS.bottom, p.grass, 3);
    // Broad stripes, as after mowing.
    for (let x = GRASS.left; x < GRASS.right - 1; x += 45.2) rect(g, x, GRASS.top, Math.min(x + 22.6, GRASS.right), GRASS.bottom, p.stripe);

    if (field.stream) {
      const bank = [];
      for (let y = GRASS.top - 200; y <= GRASS.bottom + 200; y += 4) bank.push([streamAt(field.stream, y), y]);
      g.lineJoin = 'round';
      for (const [width, colour] of [[STREAM_HALF * 2 + 5, p.bank], [STREAM_HALF * 2, p.water]]) {
        pathOf(g, bank);
        g.strokeStyle = colour;
        g.lineWidth = width * s;
        g.stroke();
      }
      const { ford } = field.stream;
      for (let row = -FORD_HALF + 5; row <= FORD_HALF - 4; row += 7.6) {
        for (const across of [-6.5, 0.4, 7]) {
          const y = ford + row + random() * 2;
          const [sx, sy] = toScreen(streamAt(field.stream, y) + across, y);
          g.fillStyle = p.stone;
          g.beginPath();
          g.ellipse(sx, sy + 0.8 * s, 3.5 * s, 2.7 * s, 0, 0, 7);
          g.fill();
          g.fillStyle = p.stoneTop;
          g.beginPath();
          g.ellipse(sx, sy, 3.4 * s, 2.4 * s, 0, 0, 7);
          g.fill();
        }
      }
    }

    // Tufts and flowers.
    for (let i = 0; i < 95; i += 1) {
      const x = GRASS.left + 6 + random() * (GRASS.right - GRASS.left - 12);
      const y = GRASS.top + 8 + random() * (GRASS.bottom - GRASS.top - 12);
      const flower = random();
      if (field.stream && Math.abs(x - streamAt(field.stream, y)) < STREAM_HALF + 7) continue;
      const [sx, sy] = toScreen(x, y);
      if (flower > 0.74) {
        g.fillStyle = flower > 0.87 ? p.flower : p.bloom;
        for (const [dx, dy] of [[-0.9, 0], [0.9, 0], [0, -0.9], [0, 0.9]]) {
          g.beginPath();
          g.arc(sx + dx * s, sy + dy * s, 0.75 * s, 0, 7);
          g.fill();
        }
      } else {
        g.strokeStyle = p.tuft;
        g.lineWidth = 0.7 * s;
        g.lineCap = 'round';
        g.beginPath();
        for (const [dx, high] of [[-1.5, 2.1], [0, 3], [1.5, 2.1]]) {
          g.moveTo(sx + dx * 0.4 * s, sy);
          g.lineTo(sx + dx * s, sy - high * s);
        }
        g.stroke();
      }
    }

    // The pen, with some straw.
    const top = field.gate - PEN.half;
    const bottom = field.gate + PEN.half;
    rect(g, GRASS.right - 1, top, GRASS.right + PEN.depth, bottom, p.pen, 1);
    rect(g, GRASS.right - 7, field.gate - GATE_HALF + 2, GRASS.right + 3, field.gate + GATE_HALF - 2, p.pen, 5);
    for (let i = 0; i < 26; i += 1) {
      const [sx, sy] = toScreen(GRASS.right + 4 + random() * (PEN.depth - 8), top + 5 + random() * (PEN.half * 2 - 9));
      const angle = random() * 3;
      g.strokeStyle = p.straw;
      g.lineWidth = 0.6 * s;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + Math.cos(angle) * 3 * s, sy + Math.sin(angle) * 1.6 * s);
      g.stroke();
    }

    // Bushes outside, wherever the window shows more than the view, and in the strip beside the pen.
    const [ax, ay] = toScreen(field.gate > 105 ? 256 : 258, field.gate > 105 ? 22 : 190);
    drawBush(g, p, ax, ay, 1.15 * s, random);
    const box = place.turned ? [place.x, place.y, VIEW.height * s, VIEW.width * s] : [place.x, place.y, VIEW.width * s, VIEW.height * s];
    const bushes = [];
    for (let i = 0; i < 40; i += 1) {
      const x = random() * size.width;
      const y = random() * (size.height + 20);
      const clear = 12 * s;
      if (x > box[0] - clear && x < box[0] + box[2] + clear && y > box[1] - clear * 0.4 && y < box[1] + box[3] + clear * 1.8) continue;
      if (bushes.some(([bx, by]) => Math.hypot(bx - x, by - y) < 26 * s)) continue;
      bushes.push([x, y, 0.8 + random() * 0.6]);
    }
    for (const [x, y, big] of bushes.sort((a, b) => a[1] - b[1])) drawBush(g, p, x, y, big * s, random);
  }

  function drawBush(g, p, x, y, s, random) {
    g.fillStyle = p.shadow;
    g.beginPath();
    g.ellipse(x, y, 9 * s, 3 * s, 0, 0, 7);
    g.fill();
    g.fillStyle = p.trunk;
    g.fillRect(x - s, y - 6 * s, 2 * s, 6 * s);
    const lean = random() * 2 - 1;
    for (const [dx, dy, r, colour] of [[-4, -8, 5, p.leaf], [4, -8, 5.2, p.leaf], [0, -11, 6.4, p.leaf], [-1.6 + lean, -12.4, 4.4, p.leafTop], [3 + lean, -9.4, 3, p.leafTop]]) {
      g.fillStyle = colour;
      g.beginPath();
      g.arc(x + dx * s, y + dy * s, r * s, 0, 7);
      g.fill();
    }
  }

  /** Every stretch of fence, with where it stands, so that it can be in front of a sheep or behind it. */
  function fences(field) {
    const top = field.gate - PEN.half;
    const bottom = field.gate + PEN.half;
    const { left, right } = GRASS;
    const far = right + PEN.depth;
    return [
      [[left, GRASS.top], [right, GRASS.top]], [[left, GRASS.bottom], [right, GRASS.bottom]], [[left, GRASS.top], [left, GRASS.bottom]],
      [[right, GRASS.top], [right, field.gate - GATE_HALF]], [[right, field.gate + GATE_HALF], [right, GRASS.bottom]],
      [[right, top], [far, top]], [[right, bottom], [far, bottom]], [[far, top], [far, bottom]],
    ];
  }

  function drawFence(p, [from, to]) {
    const s = place.scale;
    const [ax, ay] = toScreen(...from);
    const [bx, by] = toScreen(...to);
    const long = Math.hypot(bx - ax, by - ay);
    const count = Math.max(1, Math.round(long / (15 * s)));
    c.lineCap = 'round';
    c.strokeStyle = p.fence;
    c.lineWidth = 1.05 * s;
    for (const high of [2.4, 5]) {
      c.beginPath();
      c.moveTo(ax, ay - high * s);
      c.lineTo(bx, by - high * s);
      c.stroke();
    }
    c.strokeStyle = p.fenceDark;
    c.lineWidth = 1.7 * s;
    for (let i = 0; i <= count; i += 1) {
      const x = ax + ((bx - ax) * i) / count;
      const y = ay + ((by - ay) * i) / count;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x, y - 6.2 * s);
      c.stroke();
    }
  }

  /** The two posts of the gate are taller, with a small light on each. */
  function gatePost(p, field, side, glow) {
    const s = place.scale;
    const [x, y] = toScreen(GRASS.right, field.gate + side * GATE_HALF);
    c.strokeStyle = p.fenceDark;
    c.lineWidth = 2.6 * s;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x, y - 9 * s);
    c.stroke();
    c.fillStyle = glow > 0 ? '#ffd98a' : p.gate;
    c.beginPath();
    c.arc(x, y - 10.4 * s, 2 * s, 0, 7);
    c.fill();
  }

  // ---- who moves ----

  function lookOf(one, seconds, speed, way) {
    let how = looks.get(one);
    if (!how) {
      how = { stride: Math.random() * 6, right: way >= 0 };
      looks.set(one, how);
    }
    how.stride += seconds * (3 + speed * 0.34);
    // It turns round only for a clear reason, or it would flicker.
    if (way > 0.35) how.right = true;
    else if (way < -0.35) how.right = false;
    return how;
  }

  function at(x, y, right, size, draw) {
    const [sx, sy] = toScreen(x, y);
    c.save();
    c.translate(sx, sy);
    c.scale(place.scale * size * (right ? 1 : -1), place.scale * size);
    draw();
    c.restore();
  }

  function shadow(p, x, y, wide, part) {
    const [sx, sy] = toScreen(x, y);
    const s = place.scale;
    c.fillStyle = p.shadow;
    c.beginPath();
    c.ellipse(sx - Math.max(0, part - 0.3) * 5 * s, sy + 0.4 * s, wide * s * (1 + Math.max(0, part - 0.3) * 0.7), 2.3 * s, 0, 0, 7);
    c.fill();
  }

  /**
   * @param {object} round
   * @param {{ seconds: number, whistle: string|null, night: number, showRing: boolean, target: object|null, still: boolean }} how
   *   `night` runs from 0 to 1 after it got dark
   */
  function draw(round, how) {
    const p = palettes[look];
    const s = place.scale;
    const { field, dog, clock } = round;
    const key = `${field.id} ${look} ${size.width} ${size.height} ${size.sharp}`;
    if (key !== groundFor) {
      drawGround(field, p);
      groundFor = key;
    }
    const part = Number.isFinite(field.dark) ? round.time / field.dark + how.night * 0.2 : 0;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(ground, 0, 0);
    c.setTransform(size.sharp, 0, 0, size.sharp, 0, 0);
    if (field.stream) drawRipples(p, field, clock);

    if (round.ring && how.showRing) {
      const [x, y] = toScreen(round.ring.x, round.ring.y);
      c.save();
      c.strokeStyle = p.ring;
      c.globalAlpha = dog.lies ? 0.32 : 0.5;
      c.lineWidth = Math.max(1.2, 0.8 * s);
      c.setLineDash([4 * s, 3.2 * s]);
      c.lineDashOffset = -clock * 3 * s;
      c.beginPath();
      c.arc(x, y - 3 * s, round.ring.size * s, 0, 7);
      c.stroke();
      c.restore();
    }
    if (how.target) {
      const [x, y] = toScreen(how.target.x, how.target.y);
      c.strokeStyle = p.ring;
      c.globalAlpha = 0.6;
      c.lineWidth = Math.max(1.2, 0.8 * s);
      c.beginPath();
      c.arc(x, y, 4 * s, 0, 7);
      c.stroke();
      c.globalAlpha = 1;
    }

    const things = [];
    const put = (x, y, paint) => things.push({ depth: toScreen(x, y)[1], paint });
    for (const fence of fences(field)) {
      const depth = Math.min(toScreen(...fence[0])[1], toScreen(...fence[1])[1]);
      things.push({ depth, paint: () => drawFence(p, fence) });
    }
    const lit = Math.max(0, Math.min(1, (part - 0.7) * 4));
    for (const side of [-1, 1]) put(GRASS.right, field.gate + side * GATE_HALF + 0.1, () => gatePost(p, field, side, lit));

    for (const one of round.sheep) {
      const speed = Math.hypot(one.vx, one.vy);
      const way = place.turned ? one.vy : one.vx;
      const facing = speed > 2 ? way : one.stare > 0 && one.stare < 1.6 ? (place.turned ? Math.sin(one.heading) : Math.cos(one.heading)) : 0;
      const face = lookOf(one, how.seconds, speed, facing);
      const sleeps = round.state === 'dark';
      const cheers = round.state === 'won' && !how.still ? Math.max(0, Math.sin(clock * 7 + one.id * 1.7)) * 3 : 0;
      const pose = sleeps ? 'sleeping'
        : one.stubborn && one.stare > 0 && one.stare < 1.6 && !one.home ? 'staring'
          : speed > 13 ? 'running'
            : speed < 3 && one.grazes && !cheers ? 'grazing' : 'standing';
      put(one.x, one.y, () => {
        shadow(p, one.x, one.y, 6.6, part);
        at(one.x, one.y, face.right, 1, () => {
          c.translate(0, -cheers);
          drawSheep(c, p, { pose, speed, stride: face.stride, stubborn: one.stubborn, blink: (clock + one.id * 1.3) % 4.2 < 0.13, breath: Math.sin(clock * 1.7 + one.id) });
        });
        if (sleeps) drawSleep(one, clock, face.right);
      });
    }

    const speed = Math.hypot(dog.vx, dog.vy);
    const middle = round.ring && dog.lies ? round.ring : null;
    const across = middle ? (place.turned ? middle.y - dog.y : middle.x - dog.x) : place.turned ? dog.vy : dog.vx;
    const face = lookOf(dog, how.seconds, speed, speed > 5 || middle ? across : 0);
    put(dog.x, dog.y, () => {
      shadow(p, dog.x, dog.y, 6.6, part);
      at(dog.x, dog.y, face.right, 1.05, () => drawDog(c, round.kind.id, { stride: face.stride * 1.1, speed, lies: dog.lies || round.state === 'dark', time: clock }));
    });

    // The shepherd stands beside the pen, on the side with more room.
    const post = { x: GRASS.right + 17, y: field.gate > 105 ? field.gate - PEN.half - 14 : field.gate + PEN.half + 22 };
    put(post.x, post.y, () => {
      shadow(p, post.x, post.y, 4.4, part);
      at(post.x, post.y, true, 1.05, () => drawShepherd(c, { whistles: Boolean(how.whistle) }));
    });

    for (const thing of things.sort((a, b) => a.depth - b.depth)) thing.paint();
    if (round.gust) drawWind(p, round);
    drawNight(part);
    if (lit) drawLights(field, post, lit);
    drawNotes(post, how, p);
  }

  function drawRipples(p, field, clock) {
    const s = place.scale;
    c.strokeStyle = p.ripple;
    c.lineWidth = 0.8 * s;
    c.lineCap = 'round';
    for (let i = 0; i < 9; i += 1) {
      const y = GRASS.top + ((i * 23.7 + clock * 7) % (GRASS.bottom - GRASS.top - 8));
      if (Math.abs(y - field.stream.ford) < FORD_HALF + 5) continue;
      const x = (at) => streamAt(field.stream, at) + ((i * 5.3) % 11) - 5.5;
      pathOf(c, [[x(y), y], [x(y + 3), y + 3], [x(y + 6), y + 6]]);
      c.stroke();
    }
  }

  function drawWind(p, round) {
    const { wind } = round.field;
    const s = place.scale;
    const long = Math.hypot(wind.x, wind.y);
    const [ux, uy] = [wind.x / long, wind.y / long];
    c.strokeStyle = p.wind;
    c.lineWidth = 0.9 * s;
    c.lineCap = 'round';
    c.globalAlpha = Math.min(1, round.gust * 1.4);
    const high = GRASS.bottom - GRASS.top - 20;
    for (let i = 0; i < 13; i += 1) {
      const start = GRASS.top + 10 + ((((i * 47 + round.clock * 95 * Math.sign(uy)) % high) + high) % high);
      const x = GRASS.left + 14 + ((i * 61) % 205);
      const wave = (k) => Math.sin(round.clock * 4 + i + k * 0.6) * 1.3;
      const points = [0, 1, 2, 3, 4].map((k) => [x + ux * k * 4 + wave(k), start + uy * k * 4]);
      if (points.some(([, y]) => y < GRASS.top || y > GRASS.bottom)) continue;
      pathOf(c, points);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  function drawNight(part) {
    if (part <= 0.5) return;
    const soft = look === 'dark' ? 0.35 : 0;
    const [r, g, b] = dusk(part).map((one) => Math.round(one + (255 - one) * soft));
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = `rgb(${r}, ${g}, ${b})`;
    c.fillRect(0, 0, size.width, size.height);
    c.globalCompositeOperation = 'source-over';
  }

  function drawLights(field, post, lit) {
    c.globalCompositeOperation = 'screen';
    const lamps = [[GRASS.right, field.gate - GATE_HALF, 30], [GRASS.right, field.gate + GATE_HALF, 30], [post.x, post.y, 22]];
    for (const [x, y, wide] of lamps) {
      const [sx, sy] = toScreen(x, y);
      const r = wide * place.scale;
      const glow = c.createRadialGradient(sx, sy - 8 * place.scale, 0, sx, sy - 8 * place.scale, r);
      glow.addColorStop(0, `rgba(255, 200, 110, ${0.5 * lit})`);
      glow.addColorStop(1, 'rgba(255, 200, 110, 0)');
      c.fillStyle = glow;
      c.fillRect(sx - r, sy - r * 2, r * 2, r * 3);
    }
    c.globalCompositeOperation = 'source-over';
  }

  function drawSleep(one, clock, right) {
    const s = place.scale;
    const [sx, sy] = toScreen(one.x, one.y);
    for (let i = 0; i < 2; i += 1) {
      const up = (clock * 0.35 + i * 0.5 + one.id * 0.21) % 1;
      c.globalAlpha = Math.sin(up * Math.PI);
      c.fillStyle = '#ffffff';
      c.font = `600 ${(4.5 + up * 3) * s}px system-ui, sans-serif`;
      c.fillText('z', sx + (right ? 8 : -11) * s + Math.sin(up * 5) * 1.5 * s, sy - (8 + up * 12) * s);
    }
    c.globalAlpha = 1;
  }

  /** Small arcs that leave the shepherd while a whistle is held, and a word when a sheep is home. */
  function drawNotes(post, how, p) {
    const s = place.scale;
    if (how.whistle) {
      const [sx, sy] = toScreen(post.x, post.y);
      c.strokeStyle = p.ring;
      c.lineWidth = 0.9 * s;
      for (let i = 0; i < 3; i += 1) {
        const share = how.still ? (i + 1) / 4 : (how.whistleTime * 1.3 + i / 3) % 1;
        c.globalAlpha = (1 - share) * 0.8;
        c.beginPath();
        c.arc(sx - 1.5 * s, sy - 12.5 * s, (4 + share * 10) * s, Math.PI * 0.82, Math.PI * 1.28);
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    notes = notes.filter((note) => (note.age += how.seconds) < 1.3);
    for (const note of notes) {
      const [sx, sy] = toScreen(note.x, note.y);
      c.globalAlpha = Math.min(1, (1.3 - note.age) * 2);
      c.font = `600 ${Math.max(11, 6.4 * s)}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.lineWidth = 3;
      c.strokeStyle = look === 'dark' ? '#0f1117' : '#ffffff';
      c.fillStyle = look === 'dark' ? '#2dd4bf' : '#0b7a70';
      const y = sy - (16 + note.age * 9) * s;
      c.strokeText(note.text, sx, y);
      c.fillText(note.text, sx, y);
      c.textAlign = 'start';
      c.globalAlpha = 1;
    }
  }

  return {
    draw,
    resize,
    toField,
    wayToField,
    say: (text, x, y) => notes.push({ text, x, y, age: 0 }),
    clear: () => { notes = []; looks = new WeakMap(); },
    setLook: (name) => { look = name; },
    isTurned: () => place.turned,
  };
}
