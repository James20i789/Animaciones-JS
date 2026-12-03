export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const add = (a, b) => a.map((value, axis) => value + b[axis]);
export const subtract = (a, b) => a.map((value, axis) => value - b[axis]);
export const multiply = (point, scale) => point.map(value => value * scale);
const mix = (a, b, amount) => add(a, multiply(subtract(b, a), amount));
export const distance = (a, b) => Math.hypot(...subtract(b, a));
export const TAU = 2 * Math.PI;
export const ORIGIN = [0, 0, 0];
export const normalize = point => {
  const length = Math.hypot(...point);
  return length > 1e-9 ? multiply(point, 1 / length) : [1, 0, 0];
};

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Adapta createWanderingPath del repositorio. La longitud y el destino son explícitos.
export function createWanderingPath({ start, direction, segments, length, jitter, seed, endPoint }) {
  const random = seededRandom(seed);
  let current = start.slice();
  const points = [current];
  let heading = normalize(direction);
  const step = length / segments;
  for (let segment = 0; segment < segments; segment += 1) {
    const variation = heading.map(() => (random() - 0.5) * jitter);
    heading = normalize(add(heading, variation));
    current = add(current, multiply(heading, step));
    points.push(current);
  }
  if (endPoint) {
    const previous = points[points.length - 2];
    const gap = distance(previous, endPoint);
    const approach = multiply(normalize(subtract(endPoint, previous)), Math.min(step * 0.65, gap / 2));
    points[points.length - 1] = subtract(endPoint, approach);
    points.push(endPoint.slice());
  }
  return points;
}

// Interpolación Catmull–Rom centrípeta en coordenadas XYZ.
function createCurve(points, closed) {
  const count = points.length;
  const segmentCount = closed ? count : count - 1;
  const pointAt = index => {
    if (closed) return points[(index + count) % count];
    if (index < 0) return add(points[0], subtract(points[0], points[1]));
    if (index >= count) return add(points[count - 1], subtract(points[count - 1], points[count - 2]));
    return points[index];
  };

  return fraction => {
    const position = clamp(fraction, 0, 1) * segmentCount;
    const segment = Math.min(Math.floor(position), segmentCount - 1);
    const local = position - segment;
    const a = pointAt(segment - 1);
    const b = pointAt(segment);
    const c = pointAt(segment + 1);
    const d = pointAt(segment + 2);
    if (local === 0) return b;
    if (local === 1) return c;
    if (distance(b, c) < 1e-9) return b;
    const t0 = 0;
    const t1 = Math.max(1e-4, Math.sqrt(distance(a, b)));
    const t2 = t1 + Math.sqrt(distance(b, c));
    const t3 = t2 + Math.max(1e-4, Math.sqrt(distance(c, d)));
    const t = t1 + (t2 - t1) * local;
    const ab = mix(a, b, (t - t0) / (t1 - t0));
    const bc = mix(b, c, (t - t1) / (t2 - t1));
    const cd = mix(c, d, (t - t2) / (t3 - t2));
    const abc = mix(ab, bc, (t - t0) / (t2 - t0));
    const bcd = mix(bc, cd, (t - t1) / (t3 - t1));
    return mix(abc, bcd, (t - t1) / (t2 - t1));
  };
}

export function makeTrack(points, options = {}) {
  const atParameter = createCurve(points, options.closed);
  const start = atParameter(0);
  // Incluye cada punto de control en la tabla de longitud de arco.
  const segments = options.closed ? points.length : points.length - 1;
  const resolution = segments * Math.max(28, Math.ceil(480 / segments));
  const samples = [start];
  const distances = [0];
  for (let index = 1; index <= resolution; index += 1) {
    const point = atParameter(index / resolution);
    distances.push(distances[index - 1] + distance(samples[index - 1], point));
    samples.push(point);
  }
  const total = distances[resolution];

  function atDistance(fraction) {
    if (fraction <= 0 || total === 0) return samples[0];
    if (fraction >= 1) return samples[resolution];
    const target = fraction * total;
    let lower = 0;
    let upper = resolution;
    while (upper - lower > 1) {
      const middle = (lower + upper) >> 1;
      if (distances[middle] < target) lower = middle;
      else upper = middle;
    }
    const span = distances[upper] - distances[lower];
    const ratio = span > 0 ? (target - distances[lower]) / span : 0;
    return mix(samples[lower], samples[upper], ratio);
  }

  return { ...options, points, samples, total, atDistance, atParameter };
}
