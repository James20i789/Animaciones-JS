import { add, distance, makeTrack, createWanderingPath, multiply, normalize, subtract, TAU } from './curvas.mjs';

export const format = (value, digits = 1) => value.toLocaleString('es-PE', {
  minimumFractionDigits: digits, maximumFractionDigits: digits
});
const units = value => format(value) + ' u';
export const wrap = value => ((value % 1) + 1) % 1;
const range = (id, label, min, max, step, initial, unit = '') => ({ id, label, min, max, step, initial, unit, type: 'range' });
const number = (id, label, min, max, initial) => ({ id, label, min, max, step: 1, initial, type: 'number' });
const select = (id, label, values, initial = 0) => ({ id, label, values, initial, type: 'select' });
const commonPath = (settings, extras = {}) => createWanderingPath({
  start: [-8, 0, 0], direction: [1, 0.12, 0.08], segments: settings.segments ?? 13,
  length: 17, jitter: settings.jitter ?? 0.65, seed: settings.seed ?? 42, ...extras
});
export const defaultMarkers = (scene, progress) => scene.tracks.map(track => ({
  point: track.atDistance(progress), color: track.color, label: track.marker
}));

export const scenarios = [
  {
    id: 'aleatoria',
    name: 'Ruta aleatoria',
    description: 'Explora cómo la semilla, los segmentos y la variación de dirección cambian una trayectoria 3D interpolada con Catmull–Rom.',
    accent: '#c9f775',
    note: 'La misma semilla y los mismos ajustes reproducen la misma ruta.',
    controls: [
      range('jitter', 'Irregularidad', 0, 1.8, 0.05, 0.75),
      range('segments', 'Segmentos', 3, 32, 1, 14),
      number('seed', 'Semilla', 0, 999999, 42)
    ],
    actions: [{ label: 'Generar otra ruta', run: values => {
      values.seed = (values.seed + 1) % 1000000;
    }}],
    build(values) {
      const track = makeTrack(commonPath(values), { color: this.accent, name: 'Trayectoria', marker: 'Móvil' });
      return { tracks: [track] };
    }
  },
  {
    id: 'destino',
    name: 'Ruta con destino',
    description: 'Mueve la meta en los tres ejes y observa cómo el último tramo conecta con ella.',
    accent: '#75efd8',
    note: 'La curva empieza en el mismo punto y termina en las coordenadas de la meta, incluso cuando cambia la irregularidad.',
    controls: [
      range('x', 'Destino X', -2, 12, 0.5, 8),
      range('y', 'Destino Y', -4, 8, 0.5, 3),
      range('z', 'Destino Z', -8, 8, 0.5, 4),
      range('jitter', 'Irregularidad', 0, 1.8, 0.05, 0.85)
    ],
    build(values) {
      const endPoint = [values.x, values.y, values.z];
      const track = makeTrack(commonPath(values, { endPoint }), { color: this.accent, name: 'Trayectoria', marker: 'Móvil' });
      return { tracks: [track], pins: [{ point: endPoint, color: '#fff2af', label: 'Meta' }] };
    },
    metrics(scene, p) {
      return [['Distancia por recorrer', units(scene.tracks[0].total * (1 - p))]];
    }
  },
  {
    id: 'variacion',
    name: 'Dos niveles de variación',
    description: 'Compara dos rutas que reciben la misma secuencia aleatoria con distinta intensidad.',
    accent: '#fbb885',
    note: 'Si igualas los dos niveles de irregularidad, las curvas se superponen.',
    controls: [
      range('a', 'Irregularidad A', 0, 1.8, 0.05, 0.3),
      range('b', 'Irregularidad B', 0, 1.8, 0.05, 1.35),
      number('seed', 'Semilla compartida', 0, 999999, 42)
    ],
    build(values) {
      const a = makeTrack(commonPath(values, { jitter: values.a }), { color: this.accent, name: 'Ruta A', marker: 'A' });
      const b = makeTrack(commonPath(values, { jitter: values.b }), { color: '#89b7ff', name: 'Ruta B', marker: 'B' });
      return { tracks: [a, b] };
    },
    metrics({ tracks }) {
      return [['Longitud A', units(tracks[0].total)], ['Longitud B', units(tracks[1].total)]];
    }
  },
  {
    id: 'velocidad',
    name: 'Velocidad en la curva',
    description: 'Compara el avance por distancia con el avance por parámetro sobre una misma trayectoria.',
    accent: '#94c0ff',
    note: 'El móvil azul recorre distancias aproximadamente iguales en tiempos iguales. El rosa dedica el mismo tiempo a cada tramo, aunque los tramos tengan longitudes distintas.',
    controls: [
      range('gap', 'Distancia del tercer punto', 2, 9, 0.25, 6),
      range('height', 'Altura del cuarto punto', 1, 8, 0.25, 5),
      range('seconds', 'Duración', 3, 18, 0.5, 8, ' s')
    ],
    build(values) {
      const points = [[-9, 0, 0], [-8, 0.25, 0.1], [-9 + values.gap, 1.25, 2], [2, values.height, 4], [4, 2, 2], [4.6, 1.5, 1.7], [10, 0, -2]];
      return {
        tracks: [makeTrack(points, { color: this.accent, name: 'Por distancia' })],
        legend: [{ color: '#ffa4d7', name: 'Por parámetro' }]
      };
    },
    markers({ tracks: [track] }, p) {
      return [
        { point: track.atDistance(p), color: this.accent, label: 'Distancia', dy: -14 },
        { point: track.atParameter(p), color: '#ffa4d7', label: 'Parámetro', dy: 19 }
      ];
    },
    metrics({ tracks: [track] }, p, { seconds }) {
      const from = Math.max(0, p - 0.001);
      const to = Math.min(1, p + 0.001);
      const speed = distance(track.atParameter(from), track.atParameter(to)) / ((to - from) * seconds);
      return [['Por distancia', units(track.total / seconds) + '/s'], ['Por parámetro', units(speed) + '/s']];
    }
  },
  {
    id: 'convoy',
    name: 'Convoy de partículas',
    description: 'Envía varios móviles por una misma curva y ajusta la distancia entre ellos.',
    accent: '#f6dd79',
    note: 'La separación se mide sobre la curva. Los móviles aparecen al entrar en la ruta y salen al llegar al final.',
    controls: [
      range('count', 'Móviles', 1, 10, 1, 5),
      range('spacing', 'Separación', 0.5, 4, 0.25, 1.5, ' u'),
      range('jitter', 'Irregularidad', 0, 1.8, 0.05, 1.05)
    ],
    build(values) {
      return { tracks: [makeTrack(commonPath(values), { color: this.accent, name: 'Trayectoria' })] };
    },
    markers({ tracks: [track] }, p, values) {
      if (p >= 1 || track.total === 0) return [];
      const transit = track.total + (values.count - 1) * values.spacing;
      const markers = [];
      for (let i = 0; i < values.count; i += 1) {
        const offset = transit * p - i * values.spacing;
        if (offset >= -1e-8 && offset < track.total - 1e-8) {
          markers.push({ point: track.atDistance(offset / track.total), color: this.accent, radius: i === 0 ? 7 : 4.5 });
        }
      }
      return markers;
    },
    metrics(scene, p, values, markers) {
      return [['Móviles en pantalla', markers.length + ' / ' + values.count], ['Longitud', units(scene.tracks[0].total)]];
    }
  },
  {
    id: 'carriles',
    name: 'Carriles paralelos',
    description: 'Aplica un desfase lateral a una misma ruta y observa cómo cambia la velocidad al darles el mismo tiempo de recorrido.',
    accent: '#b4eaa4',
    note: 'Cada carril se desplaza lateralmente según la dirección local de la ruta original. Los móviles llegan juntos al final de sus respectivos carriles.',
    controls: [
      range('count', 'Carriles', 2, 5, 1, 3),
      range('spacing', 'Separación', 0.5, 3, 0.25, 1.75, ' u'),
      range('jitter', 'Irregularidad', 0, 1.8, 0.05, 0.95)
    ],
    build(values) {
      const colors = [this.accent, '#80ceff', '#ffb493', '#c9adff', '#ffabd9'];
      const path = commonPath(values);
      const tracks = Array.from({ length: values.count }, (_, index) => {
        const offset = (index - (values.count - 1) / 2) * values.spacing;
        const points = path.map((point, node) => {
          const [x, , z] = subtract(path[Math.min(node + 1, path.length - 1)], path[Math.max(0, node - 1)]);
          const lateral = normalize([-z, 0, x]);
          return add(point, multiply(lateral, offset));
        });
        return makeTrack(points, { color: colors[index], name: 'Carril ' + (index + 1) });
      });
      return { tracks };
    },
    metrics({ tracks }) {
      const lengths = tracks.map(track => track.total);
      return [['Ruta más corta', units(Math.min(...lengths))], ['Ruta más larga', units(Math.max(...lengths))]];
    }
  },
  {
    id: 'circuito',
    name: 'Circuito cerrado',
    description: 'Construye una curva periódica y sigue al móvil mientras pasa de una vuelta a la siguiente.',
    accent: '#d5b6ff',
    note: 'La curva usa los puntos de ambos lados de la unión para suavizar el cierre del circuito.',
    repeat: true,
    controls: [
      range('segments', 'Puntos del circuito', 4, 20, 1, 8),
      range('height', 'Ondulación vertical', 0, 5, 0.25, 2.5, ' u'),
      range('radius', 'Radio', 3, 9, 0.25, 6, ' u')
    ],
    build(values) {
      const points = Array.from({ length: values.segments }, (_, index) => {
        const angle = TAU * index / values.segments;
        return [
          values.radius * Math.cos(angle),
          values.height * Math.cos(angle * 2),
          0.75 * values.radius * Math.sin(angle)
        ];
      });
      return { tracks: [makeTrack(points, { color: this.accent, name: 'Circuito', closed: true, marker: 'Móvil' })] };
    },
    metrics({ tracks: [track] }, p) {
      return [['Longitud por vuelta', units(track.total)], ['Recorrido en esta vuelta', units(track.total * p)]];
    }
  },
  {
    id: 'ramificaciones',
    name: 'Ruta con ramificaciones',
    description: 'Elige un destino entre tres ramales que comparten el primer tramo de la ruta.',
    accent: '#ff9abd',
    note: 'Cada ramal comparte los primeros seis segmentos completos. El móvil sigue únicamente el destino que elijas.',
    controls: [
      select('branch', 'Ramal activo', ['Norte', 'Centro', 'Sur'], 1),
      range('spread', 'Apertura de los ramales', 2, 9, 0.25, 6, ' u'),
      range('jitter', 'Variación del tramo inicial', 0, 1.6, 0.05, 0.6)
    ],
    build(values) {
      const trunk = commonPath(values, { length: 10, segments: 7, seed: 345 });
      const fork = trunk[trunk.length - 1];
      const tracks = [-1, 0, 1].map((side, index) => {
        const color = index === values.branch ? this.accent : '#8194a8';
        const points = [...trunk,
          add(fork, [2, side * 0.8, side * values.spread * 0.3]),
          add(fork, [5, side * 1.6 + 0.5, side * values.spread * 0.75]),
          add(fork, [8, side * 2.2, side * values.spread])
        ];
        return makeTrack(points, { color, name: ['Norte', 'Centro', 'Sur'][index], muted: index !== values.branch });
      });
      return { tracks, active: values.branch };
    },
    markers(scene, p) {
      const selected = scene.tracks[scene.active];
      return [{ point: selected.atDistance(p), color: selected.color, label: selected.name }];
    },
    metrics(scene) {
      const selected = scene.tracks[scene.active];
      return [['Ramal activo', selected.name], ['Longitud del ramal', units(selected.total)]];
    }
  },
  {
    id: 'desnivel',
    name: 'Trayectoria con desnivel',
    description: 'Combina una ruta irregular con ascensos y descensos para observar cómo varía la altitud.',
    accent: '#89ecbe',
    note: 'La línea vertical del móvil indica su altura respecto al plano XZ. Los valores de altitud pueden ser negativos.',
    controls: [
      range('height', 'Amplitud vertical', 0, 9, 0.25, 6, ' u'),
      range('waves', 'Ondas', 1, 4, 1, 2),
      range('jitter', 'Variación horizontal', 0, 1.8, 0.05, 0.65)
    ],
    build(values) {
      const path = commonPath(values, { segments: 28, seed: 456 });
      const points = path.map(([x, , z], index) => [x, values.height * Math.sin(TAU * values.waves * index / (path.length - 1)), z]);
      const track = makeTrack(points, { color: this.accent, name: 'Trayectoria', marker: 'Móvil' });
      const altitude = track.samples.map(point => point[1]);
      return {
        tracks: [track], altitude: [Math.min(...altitude), Math.max(...altitude)], showHeight: true
      };
    },
    metrics(scene, p, values, markers) {
      return [['Altitud actual', units(markers[0].point[1])], ['Mínima / máxima', format(scene.altitude[0]) + ' / ' + units(scene.altitude[1])]];
    }
  },
  {
    id: 'editor',
    name: 'Editor de puntos',
    description: 'Selecciona un punto de control y edita sus coordenadas XYZ. La curva se redibuja al instante.',
    accent: '#a4d6ff',
    note: 'Puedes elegir el punto desde la lista o con un toque en el gráfico. La curva pasa por todos los puntos de control.',
    points: [[-9, 0, 0], [-5, 2.5, 3], [0, -1, 0.5], [4, 5, -2], [9, 0.5, 0]],
    controls: [
      select('selected', 'Punto de control', ['P1', 'P2', 'P3', 'P4', 'P5']),
      range('x', 'Coordenada X', -12, 12, 0.25, -9),
      range('y', 'Coordenada Y', -10, 10, 0.25, 0),
      range('z', 'Coordenada Z', -10, 10, 0.25, 0)
    ],
    actions: [{ label: 'Restablecer puntos', run(values) {
      values.points = this.points.map(point => point.slice());
      values.selected = 0;
      this.update(values, 'selected');
    }}],
    init(values) {
      values.points = this.points.map(point => point.slice());
    },
    update(values, field) {
      if (field === 'selected') {
        [values.x, values.y, values.z] = values.points[values.selected];
      } else if (['x', 'y', 'z'].includes(field)) {
        values.points[values.selected] = [values.x, values.y, values.z];
      }
    },
    build(values) {
      return {
        tracks: [makeTrack(values.points, { color: this.accent, name: 'Curva editable' })],
        editable: true,
        pins: values.points.map((point, index) => ({
          point, color: index === values.selected ? '#ffdf8e' : '#e8f5ff',
          label: 'P' + (index + 1)
        }))
      };
    }
  }
];
