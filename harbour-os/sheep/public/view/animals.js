// Draws the sheep, the dogs and the shepherd, all in code. Built from canon/harbour-os/apps/sheep.md.
// Each is drawn standing at 0,0 and looking to the right. The caller moves, sizes and turns it.

function oval(c, x, y, rx, ry, colour, turn = 0) {
  c.fillStyle = colour;
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  c.fill();
}

function line(c, colour, width, points) {
  c.strokeStyle = colour;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}

function shape(c, colour, path) {
  c.fillStyle = colour;
  c.fill(new Path2D(path));
}

const puffs = [[-5, -5.6, 3.3], [-3.2, -8.6, 3.4], [0.6, -9.6, 3.6], [4, -8, 3.3], [4.6, -5.2, 3], [1.4, -4, 3.3], [-2.2, -3.9, 3.2]];

/** @param {{ stride: number, speed: number, pose: string, blink: boolean, stubborn: boolean, breath: number }} how */
export function drawSheep(c, colours, how) {
  const { pose, stubborn } = how;
  const wool = stubborn ? colours.mossWool : colours.wool;
  const shade = stubborn ? colours.mossShade : colours.woolShade;
  const face = stubborn ? colours.mossFace : colours.face;
  const legs = stubborn ? colours.mossShade : colours.face;
  const sleeps = pose === 'sleeping';
  const swing = Math.sin(how.stride) * Math.min(1, how.speed / 16) * 2;
  const hop = pose === 'running' ? Math.abs(Math.sin(how.stride)) * 1.1 : 0;

  c.save();
  if (sleeps) c.translate(0, 2.2);
  else {
    line(c, legs, 1.3, [[-3.4, -3], [-3.4 + swing, 0]]);
    line(c, legs, 1.3, [[-1.6, -3], [-1.6 - swing, 0]]);
    line(c, legs, 1.3, [[2, -3], [2 - swing, 0]]);
    line(c, legs, 1.3, [[3.8, -3], [3.8 + swing, 0]]);
    c.translate(0, -hop);
  }
  c.save();
  c.scale(1, 1 + how.breath * 0.025);
  for (const [x, y, r] of puffs) oval(c, x, y + 0.7, r, r, shade);
  for (const [x, y, r] of puffs) oval(c, x, y - 0.1, r * 0.94, r * 0.92, wool);
  oval(c, 0, -6.8, 4.6, 3.4, wool);
  c.restore();
  oval(c, -7.7, -7, 1.7, 1.4, wool, 0.5);

  // The head: down in the grass, up, or resting.
  c.translate(6.3, -8);
  if (pose === 'grazing') {
    c.translate(1.2, 4 + Math.sin(how.stride * 0.6 + how.breath * 3) * 0.35);
    c.rotate(0.75);
  } else if (sleeps) c.translate(0, 2.6);
  else if (pose === 'staring') c.translate(0.4, -1.2);
  oval(c, 0.5, 0, 2.5, 3.1, face, -0.3);
  const back = pose === 'running' ? 0.75 : 0.25;
  oval(c, -2, -1.5, 1.9, 0.95, face, back);
  oval(c, -0.6, -2.7, 2, 1.4, wool);
  const eye = stubborn ? '#33343c' : colours.eye;
  if (sleeps || how.blink) line(c, eye, 0.45, [[0.7, -0.6], [1.3, -0.35], [1.9, -0.6]]);
  else {
    oval(c, 1.3, -0.7, 0.72, 0.8, eye);
    if (!stubborn) oval(c, 1.55, -0.65, 0.34, 0.42, '#1a1d27');
  }
  if (stubborn && !sleeps) line(c, '#33343c', 0.55, [[0.2, -2], [2.1, -1.5]]);
  c.restore();
}

const coats = {
  collie: { body: '#2f333f', under: '#fbfaf6', leg: '#fbfaf6', head: '#2f333f', muzzle: '#fbfaf6', tail: '#2f333f', tip: '#fbfaf6', long: 6, high: 5.4, thick: 2.5, ear: 'soft' },
  corgi: { body: '#d58d49', under: '#fdf6ea', leg: '#fdf6ea', head: '#d58d49', muzzle: '#fdf6ea', tail: '#d58d49', tip: '#d58d49', long: 6, high: 3.1, thick: 2.7, ear: 'up' },
  kelpie: { body: '#80502f', under: '#a56f45', leg: '#a56f45', head: '#80502f', muzzle: '#b98458', tail: '#6b4126', tip: '#6b4126', long: 6.2, high: 6, thick: 1.85, ear: 'sharp' },
};

/** @param {{ stride: number, speed: number, lies: boolean, time: number }} how */
export function drawDog(c, id, how) {
  const coat = coats[id];
  const fast = Math.min(1, how.speed / 50);
  const swing = Math.sin(how.stride) * 3.2 * fast;
  const high = how.lies ? 1.6 : coat.high - Math.abs(Math.sin(how.stride)) * 0.7 * fast;
  const { long, thick } = coat;
  c.save();
  const y = -high - thick * 0.6;

  if (how.lies) {
    line(c, coat.leg, 1.4, [[-long + 1, -1], [-long + 3.6, -0.6]]);
    line(c, coat.leg, 1.4, [[long - 2, -1.2], [long + 2, -0.6]]);
  } else {
    const wide = id === 'kelpie' ? 0.95 : 1.2;
    line(c, coat.tail, wide, [[-long + 1.1, y + 0.6], [-long + 0.5 - swing * 0.5, y + 2.6], [-long + 0.9 - swing, -0.4]]);
    line(c, coat.tail, wide, [[long - 3.2, y + 0.6], [long - 3.4 + swing, -0.4]]);
    line(c, coat.leg, wide, [[-long + 2.6, y + 0.6], [-long + 2.1 + swing * 0.5, y + 2.6], [-long + 2.9 + swing, 0]]);
    line(c, coat.leg, wide, [[long - 1.2, y + 0.6], [long - 1.1 - swing, 0]]);
  }

  // The tail
  const wag = Math.sin(how.time * (how.lies ? 3 : 9)) * 0.8;
  if (id === 'corgi') oval(c, -long - 0.2, y - 0.8, 1.6, 1.3, coat.tail);
  else {
    const thin = id === 'kelpie' ? 1.1 : 2;
    line(c, coat.tail, thin, [[-long + 0.4, y], [-long - 2.6, y + 0.9 + wag * 0.4], [-long - 4.4, y + 0.3 + wag]]);
    if (id === 'collie') oval(c, -long - 4.6, y + 0.3 + wag, 1.2, 0.95, coat.tip);
  }

  oval(c, -0.3, y, long, thick, coat.body);
  oval(c, 0.2, y + thick * 0.55, long * 0.75, thick * 0.45, coat.under);
  if (id === 'collie') oval(c, long - 2.2, y, 2, thick * 0.98, coat.under);
  if (id === 'corgi') oval(c, long - 1.6, y + 0.5, 1.9, thick * 0.8, coat.under);

  // The neck and the head
  line(c, id === 'collie' ? coat.under : coat.head, thick * 1.05, [[long - 2, y - 0.4], [long + 0.3, y - 1.6]]);
  c.translate(long + 0.7, y - (how.lies ? 1.9 : 2.3));
  if (how.speed > 25) c.translate(0.6, 1.3);
  if (coat.ear === 'up') {
    shape(c, coat.head, 'M-2.4 -1.2L-2.5 -5.4L0 -2.4ZM0 -2L1.2 -5.3L2 -1.2Z');
    shape(c, '#f0c9a4', 'M-1.9 -2L-2 -4.2L-0.7 -2.4ZM0.6 -2.2L1.1 -4.2L1.6 -1.8Z');
  } else if (coat.ear === 'sharp') shape(c, coat.tail, 'M-2.1 -0.6L-2.2 -4.6L0.1 -1.7ZM0 -1.5L1 -4.5L1.8 -0.8Z');
  else shape(c, coat.head, 'M-2 -0.6L-2.9 -3.6L-1 -3.7L0 -1.8ZM0.2 -1.6L0.7 -3.8L1.9 -2.8L1.6 -0.8Z');
  oval(c, 0, 0, id === 'kelpie' ? 2.2 : 2.5, id === 'kelpie' ? 1.9 : 2.3, coat.head);
  oval(c, 2.2, 0.7, 1.9, 1.15, coat.muzzle, 0.12);
  if (id === 'collie') oval(c, 1, -1, 0.55, 1.4, coat.muzzle, 0.3);
  oval(c, 3.8, 0.35, 0.65, 0.55, '#1a1d27');
  oval(c, 0.55, -0.45, 0.62, 0.68, '#ffffff');
  oval(c, 0.75, -0.4, 0.36, 0.44, '#1a1d27');
  c.restore();
}

/** @param {{ whistles: boolean, dark: number, time: number }} how */
export function drawShepherd(c, how) {
  line(c, '#8b745c', 0.9, [[6, 0], [6, -15], [6.6, -16.6], [8.2, -16.6], [8.6, -15.2]]);
  line(c, '#3c4252', 1.7, [[-1.4, -4], [-1.5, -0.4]]);
  line(c, '#3c4252', 1.7, [[1.4, -4], [1.5, -0.4]]);
  shape(c, '#5b7f8c', 'M-3.2 -3.4Q-3.6 -10.6 0 -11Q3.6 -10.6 3.2 -3.4Z');
  line(c, '#4f707c', 1.7, [[2.4, -9], [5.8, -7.6]]);
  if (how.whistles) line(c, '#4f707c', 1.7, [[-2.4, -9], [-4.6, -10.2], [-1.6, -12.2]]);
  else line(c, '#4f707c', 1.7, [[-2.5, -9], [-3.6, -5.4]]);
  oval(c, 0, -13, 2.4, 2.4, '#e9c3a3');
  shape(c, '#d8604f', 'M-2.4 -11.4Q0 -10 2.4 -11.4L2.2 -10.2Q0 -9 -2.2 -10.2Z');
  oval(c, 0, -14.3, 4, 1, '#857059');
  shape(c, '#857059', 'M-2.3 -14.3Q-2 -17.4 0 -17.2Q2 -17.4 2.3 -14.3Z');
  oval(c, -0.9, -12.9, 0.3, 0.36, '#1a1d27');
  oval(c, 0.8, -12.9, 0.3, 0.36, '#1a1d27');
  if (how.whistles) oval(c, -0.1, -11.9, 0.45, 0.5, '#7a4a3c');
}
