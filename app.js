const $ = id => document.getElementById(id);
const { beats, stages, duration, beatSeconds, getBeat } = Training;
const stageButtons = [...document.querySelectorAll('.stage')];
const playIcon = $('play').querySelector('.play-icon');
const playOverlay = $('play-overlay');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const noteLookahead = 1.5;
const notePools = ['lane-left', 'lane-right'].map(id => {
  const lane = $(id);
  return Array.from({ length: 5 }, () => {
    const note = document.createElement('div');
    note.className = 'note';
    note.hidden = true;
    lane.append(note);
    return note;
  });
});

let elapsed = 0;
let anchorTime = 0;
let anchorElapsed = 0;
let playing = false;
let rate = 1;
let muted = false;
let frameId = 0;
let lastSoundBeat = -1;
let displayedStage = -1;
let displayedPatternStart = -1;
let displayedAction = '';
let audioContext;

const canvas = $('posture');
const ctx = canvas.getContext('2d');
ctx.scale(2, 2);

function formatTime(time) {
  const seconds = Math.floor(time);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function getElapsed() {
  return playing ? Math.min(duration, anchorElapsed + (performance.now() - anchorTime) / 1000 * rate) : elapsed;
}

function syncAnchor(time) {
  elapsed = time;
  anchorElapsed = time;
  anchorTime = performance.now();
}

function updateStage(beat, time) {
  const stageIndex = beat.stageIndex;
  const stage = stages[stageIndex];
  const patternStart = Math.floor(Math.max(0, beat.patternIndex) / 4) * 4;
  if (displayedStage !== stageIndex) {
    displayedStage = stageIndex;
    displayedPatternStart = -1;
    document.documentElement.style.setProperty('--accent', stage.color);
    $('stage-badge').textContent = `第 ${stageIndex + 1} 关 · ${stage.name}`;
    stageButtons.forEach((button, index) => {
      button.classList.toggle('current', index === stageIndex);
      if (index === stageIndex) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
  }
  if (displayedPatternStart !== patternStart) {
    displayedPatternStart = patternStart;
    const visiblePattern = Array.from({ length: 4 }, (_, index) => stage.pattern[(patternStart + index) % stage.pattern.length]);
    $('pattern').replaceChildren(...visiblePattern.map(symbol => {
      const part = document.createElement('span');
      part.className = 'pattern-part';
      const word = document.createElement('span');
      word.className = 'pattern-word';
      word.textContent = symbol;
      part.append(word);
      return part;
    }));
  }

  stageButtons.forEach((button, index) => {
    const item = stages[index];
    const progress = Math.max(0, Math.min(1, (time - item.start) / (item.end - item.start)));
    button.querySelector('.stage-track span').style.width = `${progress * 100}%`;
  });
  [...$('pattern').children].forEach((part, index) => {
    part.firstElementChild.classList.toggle('active', time < duration && index === beat.patternIndex - patternStart);
  });
}

function renderNotes(time, beat) {
  const boardHeight = $('lane-left').clientHeight - 9;
  const upcoming = beats.filter(item => item.time > time && item.time <= time + noteLookahead);
  notePools.forEach((pool, index) => {
    const side = index === 0 ? 'left' : 'right';
    const notes = upcoming.filter(item => item.action[side]);
    pool.forEach((element, noteIndex) => {
      const note = notes[noteIndex];
      element.hidden = !note;
      if (note) {
        const position = (note.time - time) / noteLookahead * boardHeight;
        element.style.transform = `translateY(${-position}px)`;
      }
    });
    const hitting = time < duration && beat.action[side] && time - beat.time < (reducedMotion ? beatSeconds : 0.15);
    pool[0].parentElement.querySelector('.hit-target').classList.toggle('hit', hitting);
  });
}

function render(time) {
  const beat = getBeat(time);
  const finished = time >= duration;
  const currentTime = formatTime(time);
  $('time').textContent = currentTime;
  $('player-time').textContent = currentTime;
  $('count').textContent = String(beat.count).padStart(3, '0');
  $('counter-ring').style.setProperty('--progress', `${beat.count}%`);
  $('seek').value = time;
  $('seek').style.setProperty('--seek-progress', `${time / duration * 100}%`);
  updateStage(beat, time);
  const preparing = beat.symbol === '准备';
  $('action').textContent = finished ? '训练完成' : preparing && playing ? `准备 · ${Math.ceil(2 - time)}` : beat.action.label;
  $('action').style.color = finished ? '#74e1cf' : beat.action.color;
  renderNotes(time, beat);

  const left = !finished && beat.action.left;
  const right = !finished && beat.action.right;
  const actionKey = `${left}-${right}`;
  if (displayedAction !== actionKey) {
    displayedAction = actionKey;
    $('left-status').classList.toggle('active', left);
    $('right-status').classList.toggle('active', right);
    drawPosture(left, right);
  }
}

function updateControls() {
  playOverlay.hidden = playing;
  const label = playing ? '暂停训练' : elapsed >= duration ? '再练一次' : elapsed > 0 ? '继续训练' : '开始训练';
  $('play').setAttribute('aria-label', label);
  playOverlay.setAttribute('aria-label', label);
  $('overlay-label').textContent = label;
  playIcon.classList.toggle('paused', playing);
}

function prepareAudio() {
  if (muted || !window.AudioContext) return;
  if (!audioContext) audioContext = new AudioContext();
  if (audioContext.state === 'suspended') audioContext.resume();
}

function soundBeat(beat) {
  if (muted || !audioContext || audioContext.state !== 'running') return;
  const { left, right } = beat.action;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const start = audioContext.currentTime;
  oscillator.type = 'sine';
  oscillator.frequency.value = left && right ? 880 : left ? 660 : right ? 520 : 330;
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(left || right ? 0.13 : 0.045, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, start + 0.085);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(start);
  oscillator.stop(start + 0.09);
}

function tick() {
  const time = getElapsed();
  elapsed = time;
  render(time);
  if (time >= duration) {
    playing = false;
    updateControls();
    return;
  }
  const beat = getBeat(time);
  if (lastSoundBeat !== beat.time) {
    lastSoundBeat = beat.time;
    soundBeat(beat);
  }
  if (playing) frameId = requestAnimationFrame(tick);
}

function play() {
  if (playing) return;
  prepareAudio();
  if (elapsed >= duration) {
    elapsed = 0;
    lastSoundBeat = -1;
  }
  syncAnchor(elapsed);
  playing = true;
  updateControls();
  tick();
}

function pause() {
  if (!playing) return;
  elapsed = getElapsed();
  playing = false;
  cancelAnimationFrame(frameId);
  render(elapsed);
  updateControls();
}

function togglePlay() {
  if (playing) pause();
  else play();
}

function seek(time) {
  syncAnchor(Math.max(0, Math.min(duration, time)));
  lastSoundBeat = getBeat(elapsed).time;
  if (playing && elapsed >= duration) pause();
  render(elapsed);
  updateControls();
}

$('play').addEventListener('click', togglePlay);
playOverlay.addEventListener('click', play);
$('reset').addEventListener('click', () => {
  pause();
  seek(0);
  lastSoundBeat = -1;
});
$('seek').addEventListener('input', event => seek(Number(event.target.value)));
$('rate').addEventListener('change', event => {
  syncAnchor(getElapsed());
  rate = Number(event.target.value);
});
$('mute').addEventListener('click', () => {
  muted = !muted;
  $('mute').setAttribute('aria-pressed', String(muted));
  $('mute').setAttribute('aria-label', muted ? '开启节拍声' : '关闭节拍声');
  if (!muted) prepareAudio();
});
stageButtons.forEach((button, index) => button.addEventListener('click', () => seek(stages[index].start)));

if (document.fullscreenEnabled) {
  $('fullscreen').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen();
  });
  document.addEventListener('fullscreenchange', () => $('fullscreen').setAttribute('aria-label', document.fullscreenElement ? '退出全屏' : '全屏显示'));
} else {
  $('fullscreen').hidden = true;
}

document.addEventListener('keydown', event => {
  if (event.code === 'Space' && !['BUTTON', 'INPUT', 'SELECT'].includes(document.activeElement.tagName)) {
    event.preventDefault();
    togglePlay();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
window.addEventListener('resize', () => render(getElapsed()));

function path(shape, color) {
  ctx.fillStyle = color;
  ctx.fill(new Path2D(shape));
}

function roundRect(x, y, width, height, radius, color, border) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fillStyle = color;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

function gradient(x1, y1, x2, y2, stops) {
  const color = ctx.createLinearGradient(x1, y1, x2, y2);
  stops.forEach(([position, value]) => color.addColorStop(position, value));
  return color;
}

function arrow(x, y, direction, active, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(direction, 1);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = active ? 1 : 0.27;
  for (const offset of [0, 9]) {
    ctx.beginPath();
    ctx.moveTo(offset, -7);
    ctx.lineTo(offset + 7, 0);
    ctx.lineTo(offset, 7);
    ctx.stroke();
  }
  ctx.restore();
}

function muscleBadge(x, y, active, color) {
  ctx.save();
  if (active) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 15;
  }
  roundRect(x, y, 35, 29, 10, active ? color : '#324641', color);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = active ? '#123846' : color;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 10, y + 16);
  ctx.lineTo(x + 17.5, y + 10);
  ctx.lineTo(x + 25, y + 16);
  ctx.stroke();
  ctx.restore();
}

function drawPosture(left, right) {
  ctx.clearRect(0, 0, 360, 240);

  // 办公桌与显示器
  roundRect(104, 32, 151, 51, 4, '#234455', '#7191a0');
  roundRect(109, 37, 141, 39, 2, '#1c394c');
  roundRect(115, 43, 26, 2, 1, '#7395a6');
  roundRect(115, 49, 16, 2, 1, '#577789');
  roundRect(230, 70, 13, 1, 0, '#456d81');
  roundRect(175, 81, 9, 13, 1, '#547080');
  roundRect(159, 93, 42, 3, 1, '#547080');
  ctx.strokeStyle = '#79939e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(296, 80, 5.5, 4, 0, 0, Math.PI * 2);
  ctx.stroke();
  path('M276 76 H293 L290 89 Q285 92 279 89 Z', '#7593a0');
  roundRect(25, 92, 310, 6, 2, '#648090');
  roundRect(41, 98, 4, 132, 0, '#385464');
  roundRect(315, 98, 4, 132, 0, '#385464');
  roundRect(0, 230, 360, 1.7, 0, '#5b7582');

  // 椅子的支架和人物的腿部
  roundRect(174, 165, 12, 44, 3, '#456475');
  roundRect(176, 207, 8, 14, 2, '#527280');
  path('M177 218 L143 228 H136 V224 L178 215 L222 224 V228 H215 L182 220 L182 230 H176 Z', '#65828e');
  const pants = gradient(124, 153, 218, 216, [[0, '#6b8b9f'], [0.55, '#466274'], [1, '#304a5f']]);
  path('M145 142 Q133 157 129 178 L123 213 L140 218 L153 176 L172 155 Z', pants);
  path('M188 153 L206 176 L216 218 L235 216 L230 178 Q227 155 215 142 Z', pants);
  const shoes = gradient(0, 211, 0, 230, [[0, '#d6e7ef'], [1, '#92acbc']]);
  path('M123 212 L141 211 L143 226 Q142 229 136 229 H104 Q102 226 108 222 Z', shoes);
  path('M216 212 L235 212 L250 222 Q257 229 251 229 H219 Q216 228 216 224 Z', shoes);

  // 上半身、手臂与头部
  const shirt = gradient(128, 42, 218, 135, [[0, '#f0f6f7'], [0.5, '#d7e5eb'], [1, '#a4bece']]);
  const shadow = gradient(0, 55, 0, 111, [[0, '#e9f1f4'], [1, '#9cb4c4']]);
  path('M151 50 Q138 47 126 63 L117 80 Q111 91 119 96 Q128 100 142 85 L153 69 Z', shadow);
  path('M209 50 Q222 47 234 63 L243 80 Q249 91 241 96 Q232 100 218 85 L207 69 Z', shadow);
  path('M143 52 Q152 48 165 45 Q179 54 196 45 Q216 49 220 57 L216 96 L222 120 Q201 133 180 131 Q158 131 138 120 L144 96 Z', shirt);
  path('M140 67 Q131 59 125 75 Q124 82 132 84 Q139 86 145 74 Z', '#eef5f8');
  path('M220 67 Q229 59 235 75 Q236 82 228 84 Q221 86 215 74 Z', '#eef5f8');
  path('M147 106 Q179 117 215 106 L218 120 Q181 130 141 120 Z', '#b0c5d3');
  path('M165 45 L168 36 H192 L195 46 Q180 57 165 45 Z', '#afc5d1');
  const head = gradient(165, 5, 196, 42, [[0, '#e9f3f7'], [1, '#9eb9c9']]);
  ctx.beginPath();
  ctx.ellipse(180, 22, 17, 19, 0, 0, Math.PI * 2);
  ctx.fillStyle = head;
  ctx.fill();
  path('M168 34 Q180 40 192 34 L191 45 Q180 50 169 44 Z', '#b1c9d5');

  // 臀部的提示随节拍点亮
  const seat = gradient(145, 120, 215, 156, [[0, '#416979'], [0.5, '#354f60'], [1, '#68818a']]);
  path('M141 120 Q180 129 219 120 L228 159 Q219 170 180 168 Q141 170 132 159 Z', seat);
  path('M179 130 L181 130 L182 162 L180 162 Z', '#25414e');
  muscleBadge(141, 124, left, '#33d7f4');
  muscleBadge(184, 124, right, '#c9ec72');
  arrow(105, 143, 1, left, '#33d7f4');
  arrow(255, 143, -1, right, '#c9ec72');
  roundRect(112, 163, 136, 13, 7, gradient(0, 163, 0, 176, [[0, '#7b99a7'], [1, '#324d60']]));
}

render(0);
updateControls();
