'use strict';

const blendCenters = [-0.85, 0, 0.85];
const gaussianWidth = 0.3;
const radiansPerDegree = Math.PI / 180;

function blendingWeights(blend) {
  const weights = blendCenters.map((center) => Math.exp(-((blend - center) ** 2) / (2 * gaussianWidth ** 2)));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => weight / total);
}

const blendCurves = Array.from({ length: 101 }, (_, index) => blendingWeights(index / 50 - 1));

function impedanceAtPose(weights, stiffness, angleDegrees, velocityDegrees) {
  const angle = angleDegrees * radiansPerDegree;
  const velocity = velocityDegrees * radiansPerDegree;
  const damping = velocity <= 0 ? 4 * 0.2 * Math.sqrt(stiffness) : 0;
  const behaviorTorques = [
    -0.3 * stiffness * (angle - (-65 * radiansPerDegree)),
    0,
    -stiffness * angle - damping * velocity,
  ];
  return weights.reduce((sum, weight, index) => sum + weight * behaviorTorques[index], 0);
}

// Keep both visualizations readable at low torque and within the knee area at high torque.
function torqueStrength(torque) {
  const magnitude = Math.abs(torque);
  return magnitude < 0.25 ? 0 : magnitude / (magnitude + 14);
}

// The two images share the same scale and an origin at the neutral knee.
function drawKnee(canvas, angleDegrees, torque, bones, colors, font) {
  const ctx = canvas.getContext('2d');
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!ctx || !width || !height) return;
  const density = window.devicePixelRatio || 1;
  const pixelsX = Math.round(width * density);
  const pixelsY = Math.round(height * density);
  if (canvas.width !== pixelsX || canvas.height !== pixelsY) {
    canvas.width = pixelsX;
    canvas.height = pixelsY;
  }
  const scale = Math.min(pixelsX / 320, pixelsY / 306);
  ctx.resetTransform();
  ctx.clearRect(0, 0, pixelsX, pixelsY);
  ctx.setTransform(scale, 0, 0, scale, (pixelsX - scale * 320) / 2, (pixelsY - scale * 306) / 2);
  ctx.lineCap = 'round';
  const kneeX = 153;
  const kneeY = 136;
  const boneSpan = 300;
  const imageScale = boneSpan / 800;

  ctx.translate(kneeX, kneeY);
  ctx.setLineDash([2, 5]);
  ctx.strokeStyle = '#76908b';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 13);
  ctx.lineTo(0, 143);
  ctx.stroke();
  ctx.setLineDash([]);

  if (bones.lower.naturalWidth) {
    ctx.save();
    ctx.rotate(-angleDegrees * radiansPerDegree);
    ctx.drawImage(bones.lower, -.075 * boneSpan, -.025 * boneSpan,
      bones.lower.naturalWidth * imageScale, bones.lower.naturalHeight * imageScale);
    ctx.restore();
  }
  if (bones.thigh.naturalWidth) {
    ctx.drawImage(bones.thigh, -.06 * boneSpan, -.43 * boneSpan,
      bones.thigh.naturalWidth * imageScale, bones.thigh.naturalHeight * imageScale);
  }

  // Place the hinge marker over the mapped knee center.
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#243b38';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.fill();
  ctx.stroke();

  const strength = torqueStrength(torque);
  const sign = Math.sign(torque);
  const color = sign > 0 ? colors.extension : colors.flexion;
  const radius = 27 + 47 * strength;
  const thickness = 2.4 + 10 * strength;
  ctx.fillStyle = strength ? color : '#d0ded7';
  ctx.font = `620 16px ${font}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(formatTorque(torque), radius + thickness / 2 + 8, 2);
  if (!strength) return;

  const start = sign * (0.32 + 1.06 * strength);
  const end = -start;
  const headLength = 6 + 14 * strength;
  const headHalfWidth = 4 + 8 * strength;
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.arc(0, 0, radius, start, end, sign > 0);
  ctx.stroke();
  ctx.save();
  ctx.translate(radius * Math.cos(end), radius * Math.sin(end));
  ctx.rotate(end - sign * Math.PI / 2);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(headLength * 0.6, 0);
  ctx.lineTo(-headLength * 0.4, -headHalfWidth);
  ctx.lineTo(-headLength * 0.4, headHalfWidth);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function formatTorque(torque) {
  const value = Math.abs(torque).toFixed(1);
  const sign = Number(value) === 0 ? '' : torque < 0 ? '−' : '+';
  return `${sign}${value} N·m`;
}

class GaussianPlot {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.background = document.createElement('canvas');
  }

  x(blend) {
    return this.left + (this.right - this.left) * (blend + 1) / 2;
  }

  y(weight) {
    return this.bottom - (this.bottom - this.top) * weight;
  }

  resize() {
    const { canvas, background } = this;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const style = getComputedStyle(canvas);
    this.colors = ['--blend-flexion', '--blend-transition', '--blend-extension'].map((color) => style.getPropertyValue(color).trim());
    this.density = Math.min(window.devicePixelRatio || 1, 2);
    this.left = 43;
    this.right = width - 15;
    this.top = 11;
    this.bottom = height - 27;
    canvas.width = background.width = Math.round(width * this.density);
    canvas.height = background.height = Math.round(height * this.density);
    const ctx = background.getContext('2d');
    ctx.setTransform(this.density, 0, 0, this.density, 0, 0);
    ctx.fillStyle = '#455b63';
    ctx.font = `13px ${style.fontFamily}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    [0, 0.5, 1].forEach((weight) => ctx.fillText(`${weight * 100}%`, this.left - 8, this.y(weight)));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    [[-1, '−1'], [0, '0'], [1, '+1']].forEach(([point, label]) => ctx.fillText(label, this.x(point), this.bottom + 10));

    ctx.strokeStyle = '#cbd7da';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(this.left, this.bottom);
    ctx.lineTo(this.right, this.bottom);
    ctx.stroke();
    ctx.lineWidth = 2.25;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    this.colors.forEach((color, curve) => {
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(this.left, this.y(blendCurves[0][curve]));
      blendCurves.forEach((sample, index) => ctx.lineTo(this.x(index / 50 - 1), this.y(sample[curve])));
      ctx.stroke();
      ctx.lineTo(this.right, this.bottom);
      ctx.lineTo(this.left, this.bottom);
      ctx.closePath();
      ctx.globalAlpha = 0.07;
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  }

  render(blend, weights = blendingWeights(blend)) {
    const { context: ctx, canvas, density } = this;
    if (!density) return weights;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(this.background, 0, 0);
    ctx.setTransform(density, 0, 0, density, 0, 0);
    const x = this.x(blend);

    ctx.strokeStyle = '#768991';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, this.top);
    ctx.lineTo(x, this.bottom);
    ctx.stroke();

    const dot = (y, radius, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    };
    weights.forEach((weight, index) => dot(this.y(weight), 4, this.colors[index]));
    const dominantColor = this.colors[weights.indexOf(Math.max(...weights))];
    dot(this.bottom, 6, dominantColor);
    return weights;
  }
}

function initController() {
  const form = document.getElementById('impedance-controls');
  const kneeDiagram = document.getElementById('knee-diagram');
  const direction = document.getElementById('torque-direction');
  const chart = new GaussianPlot(document.getElementById('blend-chart'));
  const bones = { thigh: new Image(), lower: new Image() };
  const presets = Array.from(form.querySelectorAll('[data-blend]'));
  const inputs = ['blend', 'stiffness', 'angle', 'velocity'].map((id) => document.getElementById(id));
  const style = getComputedStyle(kneeDiagram);
  const colors = {
    flexion: style.getPropertyValue('--blend-flexion').trim(),
    extension: style.getPropertyValue('--blend-extension').trim(),
  };

  function update() {
    const [blend, stiffness, angle, velocity] = inputs.map((input) => input.valueAsNumber);
    const weights = blendingWeights(blend);
    const torque = impedanceAtPose(weights, stiffness, angle, velocity);
    const motion = !torqueStrength(torque) ? 'Near zero' : torque < 0 ? 'Flexion' : 'Extension';
    if (direction.textContent !== motion) direction.textContent = motion;
    direction.dataset.direction = motion.toLowerCase();
    kneeDiagram.setAttribute('aria-label', `Knee illustration. ${motion}, ${formatTorque(torque)}.`);
    drawKnee(kneeDiagram, angle, torque, bones, colors, style.fontFamily);
    chart.render(blend, weights);
    presets.forEach((button) => button.setAttribute('aria-pressed', String(blend === Number(button.dataset.blend))));
  }

  presets.forEach((button) => button.addEventListener('click', () => {
    inputs[0].value = button.dataset.blend;
    update();
  }));
  form.addEventListener('input', update);
  form.addEventListener('reset', () => requestAnimationFrame(update));
  function resize() {
    chart.resize();
    update();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(kneeDiagram);
  resizeObserver.observe(chart.canvas);
  document.fonts?.ready.then(resize);
  bones.thigh.addEventListener('load', update, { once: true });
  bones.lower.addEventListener('load', update, { once: true });
  bones.thigh.src = 'assets/anatomy/right-thigh.png';
  bones.lower.src = 'assets/anatomy/right-lower-leg.png';
  update();
}

function initTabs(tablist) {
  const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
  const panels = tabs.map((tab) => document.getElementById(tab.getAttribute('aria-controls')));

  function activate(nextIndex) {
    tabs.forEach((tab, index) => {
      const active = index === nextIndex;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      panels[index].hidden = !active;
      if (!active) panels[index].querySelector('video')?.pause();
    });
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(index));
    tab.addEventListener('keydown', (event) => {
      const destination = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (destination === undefined) return;
      event.preventDefault();
      activate(destination);
      tabs[destination].focus();
    });
  });
}

function playVideoInView(video) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const canObserve = 'IntersectionObserver' in window;
  const autoplayThreshold = video.controls ? 0.25 : 0;
  let inView = !canObserve;
  let readyToAutoplay = inView && !video.controls;
  let started = false;
  let resume = false;

  function syncPlayback() {
    if (!inView || document.hidden || (motion.matches && !video.controls)) {
      if (!video.paused && !video.ended) {
        resume = true;
        video.pause();
      }
      return;
    }
    if (resume) {
      resume = false;
    } else {
      if (started || !readyToAutoplay || motion.matches) return;
      started = true;
      video.muted = true;
    }
    if (video.paused && !video.ended) video.play().catch(() => {});
  }

  video.addEventListener('play', () => {
    started = true;
    syncPlayback();
  });
  document.addEventListener('visibilitychange', syncPlayback);
  motion.addEventListener('change', syncPlayback);
  if (!canObserve) {
    syncPlayback();
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    const entry = entries[entries.length - 1];
    inView = entry.isIntersecting;
    readyToAutoplay = inView && entry.intersectionRatio >= autoplayThreshold;
    syncPlayback();
  }, { threshold: video.controls ? [0, autoplayThreshold] : 0 });
  video.addEventListener('error', () => observer.disconnect(), { once: true });
  observer.observe(video);
}

function initMedia({ videos, links }) {
  document.querySelectorAll('[data-video]').forEach((frame) => {
    const asset = videos[frame.dataset.video];
    if (!asset?.src) return;
    const placeholder = frame.querySelector('.media-placeholder');
    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'none';
    video.setAttribute('aria-label', frame.dataset.videoLabel);
    video.src = asset.src;
    if (asset.poster) video.poster = asset.poster;
    if (asset.captions) {
      const captions = document.createElement('track');
      captions.kind = 'captions';
      captions.label = 'English';
      captions.srclang = 'en';
      captions.src = asset.captions;
      captions.default = true;
      video.append(captions);
    }
    video.addEventListener('error', () => {
      video.remove();
      placeholder.hidden = false;
    }, { once: true });
    placeholder.hidden = true;
    frame.hidden = false;
    frame.append(video);
    if (frame.hasAttribute('data-play-in-view')) playVideoInView(video);
  });

  document.querySelectorAll('[data-resource]').forEach((link) => {
    const key = link.dataset.resource;
    if (!links[key]) return;
    link.href = links[key];
    link.hidden = false;
    const pending = document.querySelector(`[data-await="${key}"]`);
    if (pending) pending.hidden = true;
  });
}


function initSimulationViewer(viewer) {
  if (!viewer) return;
  function loadScript(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = path;
      script.addEventListener('load', () => {
        script.remove();
        resolve();
      }, { once: true });
      script.addEventListener('error', () => {
        script.remove();
        reject(new Error(`Could not load ${path}`));
      }, { once: true });
      document.head.append(script);
    });
  }

  async function loadViewer() {
    try {
      await Promise.all([
        loadScript('assets/simulation/viewer.min.js'),
        loadScript('assets/simulation/h1018-model.js'),
        loadScript('assets/simulation/catalog.js'),
      ]);
      const model = globalThis.WALK_AMP_MODEL;
      const catalog = globalThis.WALK_AMP_CATALOG;
      delete globalThis.WALK_AMP_MODEL;
      delete globalThis.WALK_AMP_CATALOG;
      const clipRegistry = Object.create(null);
      globalThis.WALK_AMP_CLIPS = clipRegistry;
      const loadClip = async (clip) => {
        await loadScript(`assets/simulation/${clip.file}`);
        const data = clipRegistry[clip.id];
        delete clipRegistry[clip.id];
        return data;
      };
      await globalThis.WalkAmpViewer.mount(viewer, model, catalog, loadClip, { torqueStrength, GaussianPlot, blendingWeights });
    } catch (error) {
      const notice = viewer.querySelector('[data-sim-notice]');
      notice.textContent = 'Interactive playback is unavailable.';
      notice.hidden = false;
      console.warn('Could not load the simulation viewer.', error);
    }
  }

  if (!('IntersectionObserver' in window)) {
    loadViewer();
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    loadViewer();
  }, { rootMargin: '350px' });
  observer.observe(viewer);
}

playVideoInView(document.querySelector('.hero-video'));
initController();
document.querySelectorAll('[data-tabs]').forEach(initTabs);
initMedia(PROJECT_MEDIA);
initSimulationViewer(document.querySelector('[data-simulation-viewer]'));
