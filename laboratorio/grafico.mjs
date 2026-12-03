import { clamp, distance, ORIGIN, TAU } from './curvas.mjs';

function bounds(points) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const point of points) {
    for (let axis = 0; axis < point.length; axis += 1) {
      min[axis] = Math.min(min[axis], point[axis]);
      max[axis] = Math.max(max[axis], point[axis]);
    }
  }
  return { min, max };
}

function createProjection(scene, samples, angle, width, height) {
  const yaw = angle * Math.PI / 180;
  const cosine = Math.cos(yaw);
  const sine = Math.sin(yaw);
  const pitch = 0.6;
  const rotate = ([x, y, z]) => [
    x * cosine - z * sine,
    (x * sine + z * cosine) * Math.sin(pitch) - y * Math.cos(pitch)
  ];
  const extent = scene.showHeight ? [...samples, ...samples.map(([x, , z]) => [x, 0, z])] : samples;
  const { min: [left, top], max: [right, bottom] } = bounds(extent.map(rotate));
  const margin = Math.min(56, width * 0.14, height * 0.20);
  const zoom = Math.min((width - margin * 2) / Math.max(8, right - left), (height - margin * 2) / Math.max(5, bottom - top));
  return point => {
    const [x, y] = rotate(point);
    return [width / 2 + (x - (left + right) / 2) * zoom, height / 2 + (y - (top + bottom) / 2) * zoom];
  };
}

export function createRenderer(backdrop, graph) {
  const base = backdrop.getContext('2d');
  const overlay = graph.getContext('2d');
  if (!base || !overlay) return null;

  let width = 0;
  let height = 0;
  let project;
  let scene;
  let samples;
  let angle = 16;
  let showNodes = true;

  function resize() {
    const geometry = graph.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = geometry.width;
    height = geometry.height;
    for (const context of [base, overlay]) {
      const canvas = context.canvas;
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      context.setTransform(canvas.width / (width || 1), 0, 0, canvas.height / (height || 1), 0, 0);
    }
    drawStatic();
  }

  function stroke(context, points, color, lineWidth = 1, alpha = 1) {
    context.beginPath();
    points.forEach((point, index) => {
      const [x, y] = project(point);
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.globalAlpha = alpha;
    context.stroke();
    context.globalAlpha = 1;
  }

  function dot(context, point, radius, fill, outline) {
    const [x, y] = project(point);
    context.beginPath();
    context.arc(x, y, radius, 0, TAU);
    context.fillStyle = fill;
    context.fill();
    if (outline) {
      context.strokeStyle = outline;
      context.lineWidth = 1.4;
      context.stroke();
    }
  }

  function label(context, point, text, color = '#e5eef3', dy = -14) {
    const [x, y] = project(point);
    context.font = '600 12px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const gap = Math.min(width / 2, context.measureText(text).width / 2 + 5);
    const xSafe = clamp(x, gap, width - gap);
    const ySafe = clamp(y + dy, 9, height - 9);
    context.strokeStyle = '#101b23';
    context.lineWidth = 4;
    context.strokeText(text, xSafe, ySafe);
    context.fillStyle = color;
    context.fillText(text, xSafe, ySafe);
  }

  function drawGrid() {
    const { min: [xMin, , zMin], max: [xMax, , zMax] } = bounds(samples);
    const step = 2;
    const minX = Math.floor(Math.min(-5, xMin) / step) * step - step;
    const maxX = Math.ceil(Math.max(5, xMax) / step) * step + step;
    const minZ = Math.floor(Math.min(-5, zMin) / step) * step - step;
    const maxZ = Math.ceil(Math.max(5, zMax) / step) * step + step;
    for (let x = minX; x <= maxX; x += step) {
      stroke(base, [[x, 0, minZ], [x, 0, maxZ]], '#344958', 1, 0.66);
    }
    for (let z = minZ; z <= maxZ; z += step) {
      stroke(base, [[minX, 0, z], [maxX, 0, z]], '#344958', 1, 0.66);
    }
    stroke(base, [[minX, 0, 0], [maxX, 0, 0]], '#667f8c', 1, 0.85);
    stroke(base, [[0, 0, minZ], [0, 0, maxZ]], '#667f8c', 1, 0.85);
    stroke(base, [ORIGIN, [0, 3, 0]], '#667f8c', 1, 0.85);
    label(base, [maxX, 0, 0], 'X', '#a1b9c5');
    label(base, [0, 3, 0], 'Y', '#a1b9c5');
    label(base, [0, 0, maxZ], 'Z', '#a1b9c5', 12);
  }

  function drawStatic() {
    project = null;
    if (!scene || !width || !height) return;
    project = createProjection(scene, samples, angle, width, height);
    base.clearRect(0, 0, width, height);
    drawGrid();
    const ordered = [...scene.tracks].sort((a, b) => Number(Boolean(b.muted)) - Number(Boolean(a.muted)));
    for (const track of ordered) {
      stroke(base, track.samples, track.color, 11, track.muted ? 0.025 : 0.12);
      stroke(base, track.samples, track.color, track.muted ? 1.65 : 2.6, track.muted ? 0.7 : 1);
      if (showNodes && !scene.editable) {
        for (const point of track.points) dot(base, point, 3, '#101b23', track.color);
      }
    }
    const route = scene.tracks[scene.active ?? 0];
    if (!scene.editable) {
      const start = route.points[0];
      dot(base, start, 4, '#101b23', route.color);
      label(base, start, 'Inicio', '#d9e7ef', 17);
      if (!route.closed && !scene.pins) {
        const end = route.points.at(-1);
        dot(base, end, 4, '#101b23', route.color);
        label(base, end, 'Fin', '#d9e7ef', 17);
      }
    }
    for (const pin of scene.pins ?? []) {
      dot(base, pin.point, 5, '#101b23', pin.color);
      label(base, pin.point, pin.label, pin.color, 18);
    }
  }

  function drawMarkers(markers) {
    if (!project) return;
    overlay.clearRect(0, 0, width, height);
    for (const marker of markers) {
      if (scene.showHeight) {
        const [x, , z] = marker.point;
        stroke(overlay, [[x, 0, z], marker.point], '#cfeada', 1.5, 0.8);
        dot(overlay, [x, 0, z], 3, '#101b23', '#cfeada');
      }
      const radius = marker.radius ?? 6;
      dot(overlay, marker.point, radius + 2.5, '#101b23');
      dot(overlay, marker.point, radius, marker.color);
      if (marker.label) label(overlay, marker.point, marker.label, marker.color, marker.dy);
    }
  }

  function setScene(next) {
    scene = next;
    samples = scene.tracks.flatMap(track => track.samples);
    drawStatic();
  }

  function setView(nextAngle, nextShowNodes) {
    angle = nextAngle;
    showNodes = nextShowNodes;
    drawStatic();
  }

  function pinAt(clientX, clientY) {
    if (!project || !scene.editable) return -1;
    const { left, top } = graph.getBoundingClientRect();
    const pointer = [clientX - left, clientY - top];
    const distances = scene.pins.map(pin => distance(project(pin.point), pointer));
    const nearest = Math.min(...distances);
    return nearest <= 14 ? distances.indexOf(nearest) : -1;
  }

  return { resize, drawMarkers, setScene, setView, pinAt };
}
