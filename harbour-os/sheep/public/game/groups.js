// Which sheep belong together. Built from canon/harbour-os/apps/sheep.md, "The whistles".

/** Sheep this close count as together. */
const TOGETHER = 36;

export function middleOf(sheep) {
  let x = 0;
  let y = 0;
  for (const one of sheep) {
    x += one.x;
    y += one.y;
  }
  return { x: x / sheep.length, y: y / sheep.length };
}

/** Everybody who can be reached from one to the next is one group. */
export function groupsOf(sheep) {
  const left = new Set(sheep);
  const groups = [];
  for (const first of left) {
    left.delete(first);
    const group = [first];
    for (const one of group) {
      for (const other of left) {
        if (Math.hypot(one.x - other.x, one.y - other.y) > TOGETHER) continue;
        left.delete(other);
        group.push(other);
      }
    }
    groups.push(group);
  }
  return groups;
}

/** The largest, and the nearest to the dog when two are equal. */
export function choose(groups, dog) {
  const far = (group) => {
    const middle = middleOf(group);
    return Math.hypot(middle.x - dog.x, middle.y - dog.y);
  };
  return [...groups].sort((a, b) => b.length - a.length || far(a) - far(b))[0] || [];
}
