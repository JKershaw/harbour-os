// The three dogs. Built from canon/harbour-os/apps/sheep.md, "The dogs".
// `runs`, `circles`, `walksTo` and `scares` are the page's numbers. The others are how it feels:
// `grip` is how quickly it turns and gets going, `brakes` how quickly it stops, both per second,
// and `fright` is how wild the sheep get.
export const dogs = [
  { id: 'collie', name: 'Border Collie', about: 'Good at everything', runs: 80, circles: 48, walksTo: 20, scares: 56, grip: 7, brakes: 9, fright: 1 },
  { id: 'corgi', name: 'Corgi', about: 'Slow, turns quickly, scatters the sheep less', runs: 66, circles: 38, walksTo: 16, scares: 48, grip: 13, brakes: 14, fright: 0.8 },
  { id: 'kelpie', name: 'Kelpie', about: 'Fast, in wide curves, and runs too far', runs: 92, circles: 56, walksTo: 24, scares: 62, grip: 3.6, brakes: 3, fright: 1.1 },
];

export const dogById = (id) => dogs.find((dog) => dog.id === id) || dogs[0];
