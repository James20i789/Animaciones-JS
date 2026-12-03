import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWanderingPath, distance, makeTrack } from '../laboratorio/curvas.mjs';
import { defaultMarkers, scenarios } from '../laboratorio/escenarios.mjs';

function findScenario(id) {
  return scenarios.find(demo => demo.id === id);
}

function defaults(demo) {
  const values = Object.fromEntries(demo.controls.map(control => [control.id, control.initial]));
  demo.init?.(values);
  return values;
}

test('una semilla reproduce la ruta y el último punto coincide con el destino', () => {
  const options = { start: [0, 0, 0], direction: [1, 0, 0], segments: 7, length: 10, jitter: 0.7, seed: 42 };
  const a = createWanderingPath(options);
  assert.deepEqual(a, createWanderingPath(options));
  assert.notDeepEqual(a, createWanderingPath({ ...options, seed: 43 }));
  assert.ok(a.slice(1).every((point, i) => Math.abs(distance(a[i], point) - 10 / 7) < 1e-9));
  const endPoint = [3, 2, -4];
  const track = makeTrack(createWanderingPath({ ...options, endPoint }));
  assert.deepEqual(track.atDistance(1), endPoint);
  assert.deepEqual(track.atParameter(1), endPoint);
});

test('los puntos coincidentes producen posiciones finitas, incluso si la longitud es cero', () => {
  const origin = [0, 0, 0];
  const track = makeTrack([origin, origin, [1, 0, 0]]);
  assert.ok(track.samples.every(point => point.every(Number.isFinite)));
  assert.ok(track.total >= 1);
  const stationary = makeTrack([origin, origin, origin]);
  assert.equal(stationary.total, 0);
  assert.deepEqual(stationary.atDistance(0.5), origin);
});

test('el muestreo incluye los nodos y el avance por distancia es uniforme sobre una recta', () => {
  const points = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [12, 0, 0]];
  const track = makeTrack(points);
  assert.equal(track.total, 12);
  for (const point of points) {
    assert.ok(track.samples.some(sample => distance(sample, point) < 1e-9));
  }
  for (const progress of [0.2, 0.5, 0.8]) {
    assert.ok(Math.abs(track.atDistance(progress)[0] - 12 * progress) < 1e-9);
  }
  assert.ok(distance(track.atDistance(0.5), track.atParameter(0.5)) > 1);
});

test('el circuito conserva ondulación con cuatro puntos y cierra la vuelta', () => {
  const demo = findScenario('circuito');
  const [track] = demo.build({ ...defaults(demo), segments: 4, height: 3 }).tracks;
  assert.ok(Math.max(...track.samples.map(point => point[1])) > 2.9);
  assert.ok(Math.min(...track.samples.map(point => point[1])) < -2.9);
  assert.deepEqual(track.atDistance(0), track.atDistance(1));
  assert.ok(distance(track.atDistance(0.999), track.atDistance(0.001)) < track.total * 0.003);
});

test('el convoy mantiene la separación sobre la curva y termina vacío', () => {
  const demo = findScenario('convoy');
  const values = { ...defaults(demo), count: 3, spacing: 2 };
  const scene = demo.build(values);
  const [track] = scene.tracks;
  assert.equal(demo.markers(scene, 0, values).length, 1);
  const offsets = [6, 4, 2];
  const markers = demo.markers(scene, 6 / (track.total + 4), values);
  assert.equal(markers.length, offsets.length);
  markers.forEach((marker, index) => {
    assert.ok(distance(marker.point, track.atDistance(offsets[index] / track.total)) < 1e-9);
  });
  assert.equal(demo.markers(scene, (track.total + 3) / (track.total + 4), values).length, 1);
  assert.deepEqual(demo.markers(scene, 1, values), []);
});

test('los ramales comparten los seis tramos indicados y el móvil sigue el seleccionado', () => {
  const demo = findScenario('ramificaciones');
  const scene = demo.build({ ...defaults(demo), branch: 2 });
  const [first, second, third] = scene.tracks;
  for (let step = 0; step <= 60; step += 1) {
    const p = step / 100;
    assert.deepEqual(first.atParameter(p), second.atParameter(p));
    assert.deepEqual(first.atParameter(p), third.atParameter(p));
  }
  assert.notDeepEqual(first.atDistance(1), third.atDistance(1));
  assert.deepEqual(demo.markers(scene, 1)[0].point, third.atDistance(1));
});

test('el editor sincroniza la selección y restaura una copia de los puntos', () => {
  const demo = findScenario('editor');
  const values = defaults(demo);
  values.selected = 2;
  demo.update(values, 'selected');
  values.y = 7;
  demo.update(values, 'y');
  assert.deepEqual(values.points[2], [0, 7, 0.5]);
  assert.notDeepEqual(values.points, defaults(demo).points);
  demo.actions[0].run.call(demo, values);
  assert.deepEqual(values, defaults(demo));
});

for (const demo of scenarios) {
  test(demo.name + ' produce curvas, marcadores y mediciones válidos en sus límites', () => {
    for (const limit of ['initial', 'min', 'max']) {
      const values = defaults(demo);
      for (const control of demo.controls) {
        values[control.id] = control[limit] ?? control.initial;
        demo.update?.(values, control.id);
      }
      const scene = demo.build(values);
      for (const track of scene.tracks) {
        assert.ok(Number.isFinite(track.total) && track.total > 0);
        assert.ok(track.samples.every(point => point.every(Number.isFinite)));
      }
      for (const progress of [0, 0.5, 1]) {
        const markers = demo.markers?.(scene, progress, values) ?? defaultMarkers(scene, progress);
        assert.ok(markers.every(marker => marker.point.every(Number.isFinite)));
        const metrics = demo.metrics?.(scene, progress, values, markers) ?? [];
        assert.ok(metrics.every(([, value]) => !/NaN|Infinity|undefined/.test(value)));
      }
    }
  });
}
