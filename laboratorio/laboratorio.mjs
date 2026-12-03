import { clamp } from './curvas.mjs';
import { defaultMarkers, format, scenarios, wrap } from './escenarios.mjs';
import { createRenderer } from './grafico.mjs';

const byId = id => document.getElementById(id);
const graph = byId('graph');
const renderer = createRenderer(byId('backdrop'), graph);

if (renderer) {
  start();
} else {
  const warning = byId('error');
  warning.hidden = false;
  warning.textContent = 'Este navegador no admite Canvas 2D.';
}

function start() {
  const scenarioList = byId('scenarios');
  const sceneName = byId('scene-name');
  const controls = byId('controls');
  const actions = byId('actions');
  const percent = byId('percent');
  const progressInput = byId('progress');
  const playButton = byId('play');
  const playLabel = playButton.querySelector('span');
  const angleInput = byId('angle');
  const angleValue = byId('angle-value');
  const showNodes = byId('show-nodes');
  const metricList = byId('metrics');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const fields = new Map();
  const links = new Map();
  let demo;
  let scene;
  let values;
  let progress = 0;
  let playback = null;
  let angle = Number(angleInput.value);
  let drag = null;

  function updatePlayLabel() {
    playButton.dataset.state = playback ? 'playing' : 'paused';
    playLabel.textContent = playback ? 'Pausar' : progress >= 1 ? 'Repetir' : 'Reproducir';
  }

  function pause() {
    if (playback) cancelAnimationFrame(playback.frame);
    playback = null;
    updatePlayLabel();
  }

  function advance(now) {
    if (!playback) return;
    playback.started ??= now;
    progress = playback.from + (now - playback.started) / ((values.seconds ?? 8) * 1000);
    if (progress >= 1 && !demo.repeat) {
      progress = 1;
      pause();
    } else {
      progress = wrap(progress);
      playback.frame = requestAnimationFrame(advance);
    }
    draw();
  }

  function play() {
    if (progress >= 1) progress = 0;
    playback = { from: progress, started: null, frame: requestAnimationFrame(advance) };
    updatePlayLabel();
    draw();
  }

  function updateMetrics(markers) {
    const progressText = Math.round(progress * 100) + ' %';
    progressInput.value = Math.round(progress * 1000);
    if (percent.textContent !== progressText) {
      percent.textContent = progressText;
      progressInput.setAttribute('aria-valuetext', progressText);
    }
    const [track] = scene.tracks;
    const rows = demo.metrics?.(scene, progress, values, markers) ?? [
      ['Longitud de la curva', format(track.total) + ' u'],
      ['Puntos de control', String(track.points.length)]
    ];
    rows.forEach(([term, detail], index) => {
      let row = metricList.children[index];
      if (!row) {
        row = document.createElement('div');
        row.append(document.createElement('dt'), document.createElement('dd'));
        metricList.append(row);
      }
      if (row.firstElementChild.textContent !== term) row.firstElementChild.textContent = term;
      if (row.lastElementChild.textContent !== detail) row.lastElementChild.textContent = detail;
    });
  }

  function draw() {
    const markers = demo.markers?.(scene, progress, values) ?? defaultMarkers(scene, progress);
    renderer.drawMarkers(markers);
    updateMetrics(markers);
  }

  function rebuild() {
    for (const control of demo.controls) {
      const { input, readout } = fields.get(control.id);
      input.value = values[control.id];
      if (readout) {
        const precision = String(control.step).split('.')[1]?.length ?? 0;
        readout.textContent = format(values[control.id], precision) + control.unit;
        input.setAttribute('aria-valuetext', readout.textContent);
      }
    }
    scene = demo.build(values);
    renderer.setScene(scene);
    const entries = [...scene.tracks, ...(scene.legend ?? [])].map(entry => {
      const item = document.createElement('span');
      const swatch = document.createElement('i');
      swatch.style.backgroundColor = entry.color;
      item.append(swatch, entry.name);
      return item;
    });
    byId('legend').replaceChildren(...entries);
    byId('nodes-option').hidden = Boolean(scene.editable);
    draw();
  }

  function updateControl(id, value) {
    pause();
    values[id] = value;
    demo.update?.(values, id);
    rebuild();
  }

  function renderControl(control) {
    const group = document.createElement('div');
    const label = document.createElement('label');
    const input = document.createElement(control.type === 'select' ? 'select' : 'input');
    let readout;
    group.className = 'control';
    input.id = 'control-' + control.id;
    label.htmlFor = input.id;
    label.textContent = control.label;
    if (control.type === 'select') {
      control.values.forEach((name, index) => input.add(new Option(name, index)));
    } else {
      input.type = control.type;
      input.min = control.min;
      input.max = control.max;
      input.step = control.step;
    }
    if (control.type === 'range') {
      readout = document.createElement('span');
      readout.setAttribute('aria-hidden', 'true');
      label.append(readout);
    }
    input.addEventListener(control.type === 'range' ? 'input' : 'change', () => {
      const value = control.type === 'select' ? Number(input.value) : input.valueAsNumber;
      let next = Number.isFinite(value) ? value : values[control.id];
      if (control.type === 'number') next = clamp(Math.round(next), control.min, control.max);
      updateControl(control.id, next);
    });
    fields.set(control.id, { input, readout });
    group.append(label, input);
    return group;
  }

  function renderAction(action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      pause();
      action.run.call(demo, values);
      progress = 0;
      updatePlayLabel();
      rebuild();
    });
    return button;
  }

  function setView(nextAngle) {
    angle = clamp(Math.round(nextAngle), -180, 180);
    angleInput.value = angle;
    angleValue.textContent = angle + '°';
    angleInput.setAttribute('aria-valuetext', angle + ' grados');
    renderer.setView(angle, showNodes.checked);
    draw();
  }

  function revealActiveScenario() {
    if (scenarioList.scrollWidth <= scenarioList.clientWidth) return;
    const { left, width } = links.get(demo.id).getBoundingClientRect();
    const list = scenarioList.getBoundingClientRect();
    if (left < list.left || left + width > list.right) {
      scenarioList.scrollBy(left - list.left - (list.width - width) / 2, 0);
    }
  }

  function renderScenario({ focus = false } = {}) {
    const requested = new URLSearchParams(location.search).get('demo');
    const next = scenarios.find(scenario => scenario.id === requested) ?? scenarios[0];
    if (next === demo) {
      if (focus) sceneName.focus();
      return;
    }
    pause();
    progress = 0;
    if (demo) links.get(demo.id).removeAttribute('aria-current');
    demo = next;
    links.get(demo.id).setAttribute('aria-current', 'page');
    document.title = demo.name + ' · Laboratorio de trayectorias';
    sceneName.textContent = demo.name;
    byId('description').textContent = demo.description;
    byId('note').textContent = demo.note;
    values = Object.fromEntries(demo.controls.map(control => [control.id, control.initial]));
    demo.init?.(values);
    fields.clear();
    controls.replaceChildren(...demo.controls.map(renderControl));
    actions.replaceChildren(...(demo.actions ?? []).map(renderAction));
    metricList.replaceChildren();
    rebuild();
    updatePlayLabel();
    revealActiveScenario();
    if (focus) sceneName.focus();
  }

  for (const scenario of scenarios) {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = '?demo=' + encodeURIComponent(scenario.id);
    link.textContent = scenario.name;
    link.style.setProperty('--scene-color', scenario.accent);
    link.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (scenario !== demo) history.pushState(null, '', link.href);
      renderScenario({ focus: true });
    });
    li.append(link);
    scenarioList.append(li);
    links.set(scenario.id, link);
  }

  progressInput.setAttribute('aria-valuetext', '0 %');
  playButton.addEventListener('click', () => playback ? pause() : play());
  progressInput.addEventListener('input', () => {
    progress = Number(progressInput.value) / 1000;
    pause();
    draw();
  });
  angleInput.addEventListener('input', () => setView(Number(angleInput.value)));
  showNodes.addEventListener('change', () => setView(angle));
  graph.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    setView(angle + (event.key === 'ArrowLeft' ? -5 : 5));
  });
  graph.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, angle, moved: false };
    graph.setPointerCapture(event.pointerId);
  });
  graph.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) > 5) drag.moved = true;
    if (drag.moved) setView(drag.angle + dx * 0.7);
  });
  graph.addEventListener('pointerup', event => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.moved && Math.abs(event.clientY - drag.y) < 6) {
      const selected = renderer.pinAt(event.clientX, event.clientY);
      if (selected >= 0) updateControl('selected', selected);
    }
    drag = null;
  });
  graph.addEventListener('lostpointercapture', event => {
    if (drag?.id === event.pointerId) drag = null;
  });
  window.addEventListener('popstate', () => renderScenario());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  motion.addEventListener('change', event => {
    if (event.matches) pause();
  });

  renderScenario();
  byId('workspace').hidden = false;
  revealActiveScenario();
  setView(angle);
  renderer.resize();
  draw();
  new ResizeObserver(() => {
    renderer.resize();
    draw();
  }).observe(graph);
}
