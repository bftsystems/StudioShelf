import { renderNotation, setPlaybackPosition, toText, toMusicXML, toMidi } from './notation.mjs';

const byId = id => document.getElementById(id);
const sourceLabels = {
  mix: 'Full mix',
  guitar: 'Guitar stem',
  bass: 'Bass stem',
  keys: 'Keys stem',
  vocals: 'Vocal stem',
  cajon: 'Drums or cajon stem',
  other: 'Other isolated instrument',
};
const validExtension = /\.(mp3|mp4|wav|wave|m4a|aac|flac|ogg|opus|aif|aiff|webm)$/i;
const maxFileBytes = 150 * 1024 * 1024;
const maxDuration = 15 * 60;
const voicePitches = { bass: 36, mid: 45, snare: 38 };
const pageSize = 24;
const sources = [];
let sequence = 0;
let job = null;
let activeTrack = null;
let previewSource = null;
let audioURL = null;
let mode = 'staff';
let notePage = 0;
let dragDepth = 0;
let lastScore = null;
let playbackFrame = null;
let followedSystem = null;

const fileInput = byId('file-input');
const dropZone = byId('drop-zone');
const sourceList = byId('source-list');
const audio = byId('audio');
const canvas = byId('waveform');
const seek = byId('seek');
const playButton = byId('play-button');
const player = byId('player');
const followScore = byId('follow-score');
const trackSelect = byId('track-select');
const notation = byId('notation');
const bpmInput = byId('bpm');
const sensitivity = byId('sensitivity');
const transcribeButton = byId('transcribe-button');

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function option(value, label) {
  const node = element('option', label);
  node.value = value;
  return node;
}

function removeButton(label) {
  const node = element('button');
  node.type = 'button';
  node.className = 'icon-button';
  node.setAttribute('aria-label', label);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#i-close');
  svg.append(use);
  node.append(svg);
  return node;
}

function setSourceMode(youtube) {
  byId('file-mode').setAttribute('aria-pressed', String(!youtube));
  byId('youtube-mode').setAttribute('aria-pressed', String(youtube));
  byId('youtube-panel').hidden = !youtube;
}

byId('file-mode').onclick = () => setSourceMode(false);
byId('youtube-mode').onclick = () => setSourceMode(true);

function videoId(value) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    const [, route, segment] = url.pathname.split('/');
    let id = null;
    if (url.hostname === 'youtu.be') id = route;
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(url.hostname)) {
      if (route === 'watch') id = url.searchParams.get('v');
      if (['shorts', 'live', 'embed'].includes(route)) id = segment;
    }
    return /^[\w-]{11}$/.test(id ?? '') ? id : null;
  } catch {
    return null;
  }
}

byId('youtube-form').addEventListener('submit', event => {
  event.preventDefault();
  const id = videoId(byId('youtube-url').value.trim());
  const error = byId('youtube-error');
  error.hidden = Boolean(id);
  if (!id) {
    error.textContent = 'Enter a link to a single YouTube video.';
    return;
  }
  const reference = byId('youtube-reference');
  reference.href = 'https://www.youtube.com/watch?v=' + id;
  reference.hidden = false;
  dropZone.focus();
});

function importFiles(files) {
  if (job) return;
  const problems = [];
  let changed = false;
  for (const file of files) {
    if (!validExtension.test(file.name) && !file.type.startsWith('audio/') && file.type !== 'video/mp4') {
      problems.push(file.name + ' is not a supported audio or MP4 file.');
      continue;
    }
    if (!file.size || file.size > maxFileBytes) {
      problems.push(file.name + ' must contain audio and be under 150 MB.');
      continue;
    }
    if (sources.some(source => source.file.name === file.name &&
      source.file.size === file.size && source.file.lastModified === file.lastModified)) continue;
    sources.push({ id: ++sequence, file, kind: 'mix', result: null, waveform: null, bpmOverride: null, error: '' });
    changed = true;
  }
  const message = byId('import-message');
  message.textContent = problems.join(' ');
  message.hidden = problems.length === 0;
  if (!changed) return;
  updateSources();
  if (!activeTrack) setPreview(sources[0]);
}

dropZone.onclick = () => fileInput.click();
fileInput.addEventListener('change', () => {
  importFiles(fileInput.files);
  fileInput.value = '';
});
dropZone.addEventListener('dragenter', event => {
  event.preventDefault();
  if (!job && event.dataTransfer.types.includes('Files')) {
    dragDepth++;
    dropZone.classList.add('is-dragging');
  }
});
dropZone.addEventListener('dragover', event => {
  event.preventDefault();
  event.dataTransfer.dropEffect = job ? 'none' : 'copy';
});
dropZone.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) dropZone.classList.remove('is-dragging');
});
dropZone.addEventListener('drop', event => {
  event.preventDefault();
  dragDepth = 0;
  dropZone.classList.remove('is-dragging');
  importFiles(event.dataTransfer.files);
});

function updateSources() {
  sourceList.replaceChildren();
  sourceList.hidden = !sources.length;
  dropZone.disabled = Boolean(job);
  sensitivity.disabled = Boolean(job);
  transcribeButton.disabled = Boolean(job) || !sources.length;

  for (const source of sources) {
    const row = element('li');
    row.className = 'source-item';
    const name = element('span', source.file.name);
    name.className = 'source-name';
    name.title = source.file.name;
    const remove = removeButton('Remove ' + source.file.name);
    remove.disabled = Boolean(job);
    const selector = element('select');
    selector.setAttribute('aria-label', 'Instrument for ' + source.file.name);
    selector.disabled = Boolean(job);
    for (const [kind, label] of Object.entries(sourceLabels)) selector.append(option(kind, label));
    selector.value = source.kind;
    selector.onchange = () => {
      source.kind = selector.value;
      source.result = null;
      source.error = '';
      row.querySelector('.source-error')?.remove();
      refreshTracks();
    };
    remove.onclick = () => {
      sources.splice(sources.indexOf(source), 1);
      updateSources();
      refreshTracks();
    };
    row.append(name, remove, selector);
    if (source.error) {
      const error = element('p', source.error);
      error.className = 'source-error';
      row.append(error);
    }
    sourceList.append(row);
  }
}

sensitivity.oninput = () => { byId('sensitivity-value').value = sensitivity.value + '%'; };

function formatClock(value) {
  const seconds = Math.max(0, Math.floor(value || 0));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function setPreview(source) {
  if (source !== previewSource) {
    audio.pause();
    if (audioURL) URL.revokeObjectURL(audioURL);
    audioURL = source ? URL.createObjectURL(source.file) : null;
    if (audioURL) audio.src = audioURL;
    else {
      audio.removeAttribute('src');
      audio.load();
    }
    previewSource = source;
  }
  updatePlayer();
}

function updatePlayer() {
  const total = Number.isFinite(audio.duration) ? audio.duration : previewSource?.result?.duration ?? 0;
  playButton.disabled = !previewSource || Boolean(audio.error);
  playButton.setAttribute('aria-label', audio.paused ? 'Play source' : 'Pause source');
  byId('play-icon').setAttribute('href', audio.paused ? '#i-play' : '#i-pause');
  seek.disabled = !total || Boolean(audio.error);
  seek.max = total || 1;
  seek.value = audio.currentTime || 0;
  byId('player-clock').textContent = formatClock(audio.currentTime) + ' / ' + formatClock(total);
  drawWaveform(total ? audio.currentTime / total : 0);
  updatePlayhead();
}

function followPlayhead(system) {
  if (system !== followedSystem) {
    const row = system.getBoundingClientRect();
    const transport = player.getBoundingClientRect();
    if (row.top < transport.bottom + 10 || row.bottom > window.innerHeight - 12) {
      window.scrollBy({ top: row.top - transport.height - 20, behavior: 'auto' });
    }
    followedSystem = system;
  }

  if (notation.scrollWidth <= notation.clientWidth) return;
  const cursor = system.querySelector('.notation-playhead').getBoundingClientRect();
  const viewport = notation.getBoundingClientRect();
  const margin = Math.min(28, notation.clientWidth / 8);
  if (cursor.left < viewport.left + margin || cursor.right > viewport.left + notation.clientWidth - margin) {
    notation.scrollLeft += cursor.left - viewport.left - notation.clientWidth * 0.24;
  }
}

function updatePlayhead(follow = !audio.paused && !audio.ended) {
  const hasScore = activeTrack && activeTrack.source === previewSource && mode !== 'notes' && !audio.error;
  const system = setPlaybackPosition(notation, hasScore ? audio.currentTime : null);
  if (system && follow && followScore.checked) followPlayhead(system);

  const playing = system && !audio.paused && !audio.ended;
  if (playing && playbackFrame === null) {
    playbackFrame = requestAnimationFrame(() => {
      playbackFrame = null;
      updatePlayhead();
    });
  } else if (!playing && playbackFrame !== null) {
    cancelAnimationFrame(playbackFrame);
    playbackFrame = null;
  }
}

function drawWaveform(position = 0) {
  const width = Math.round(canvas.clientWidth * devicePixelRatio);
  const height = Math.round(canvas.clientHeight * devicePixelRatio);
  if (!width || !height) return;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.clearRect(0, 0, width, height);
  const peaks = previewSource?.waveform;
  const bars = Math.min(150, Math.max(10, Math.floor(canvas.clientWidth / 4)));
  const step = width / bars;
  for (let i = 0; i < bars; i++) {
    const peak = peaks ? peaks[Math.floor(i / bars * peaks.length)] : 0.055;
    const size = Math.max(2 * devicePixelRatio, Math.min(height, height * peak * 1.3));
    context.fillStyle = i / bars < position ? '#5848c9' : peaks ? '#ab9fe0' : '#ccc4e4';
    context.fillRect(i * step, (height - size) / 2, step * 0.56, size);
  }
}

audio.addEventListener('play', () => { followedSystem = null; });
audio.addEventListener('seeked', () => {
  followedSystem = null;
  updatePlayhead(true);
});
for (const event of ['loadedmetadata', 'timeupdate', 'play', 'pause', 'ended', 'error', 'emptied']) {
  audio.addEventListener(event, updatePlayer);
}
playButton.onclick = async () => {
  if (!audio.paused) audio.pause();
  else {
    try {
      await audio.play();
    } catch {
      byId('work-status').textContent = 'This source cannot be played by your browser.';
    }
  }
};
seek.oninput = () => {
  if (!Number.isFinite(audio.duration)) return;
  audio.currentTime = Number(seek.value);
  followedSystem = null;
  updatePlayhead(true);
};
followScore.onchange = () => {
  followedSystem = null;
  updatePlayhead(true);
};
if (typeof ResizeObserver === 'function') new ResizeObserver(updatePlayer).observe(canvas);
else window.addEventListener('resize', updatePlayer);

async function decode(file) {
  const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineContext) throw new Error('Use a browser with Web Audio support.');
  const input = await file.arrayBuffer();
  const context = new OfflineContext(1, 1, 22050);
  try {
    return await context.decodeAudioData(input);
  } catch {
    throw new Error('The browser could not read this audio track. Try a WAV or MP3 copy.');
  }
}

function getMono(decoded) {
  const peaks = new Float32Array(320);
  const mono = new Float32Array(decoded.length);
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, channel) => decoded.getChannelData(channel));
  for (let i = 0; i < decoded.length; i++) {
    let sum = 0;
    for (const channel of channels) sum += channel[i];
    mono[i] = sum / channels.length;
    const bucket = Math.floor(i / decoded.length * peaks.length);
    peaks[bucket] = Math.max(peaks[bucket], Math.abs(mono[i]));
  }
  return { mono, peaks };
}

function analyze(worker, payload, onProgress) {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (data.result) resolve(data.result);
      else if (data.error) reject(new Error(data.error));
      else onProgress(data.progress);
    };
    worker.onerror = () => reject(new Error('The transcription worker could not run. Load the site over HTTP or HTTPS.'));
    worker.postMessage(payload, [payload.samples.buffer]);
    job.reject = reject;
  });
}

function report(text, value) {
  byId('progress-label').textContent = text;
  byId('progress').value = value;
}

async function runTranscription() {
  if (job || !sources.length) return;
  const currentJob = { worker: null, reject: null, cancelled: false };
  const level = Number(sensitivity.value) / 100;
  job = currentJob;
  const progressBox = byId('progress-box');
  progressBox.hidden = false;
  updateSources();
  let completed = 0;
  let failures = 0;
  try {
    currentJob.worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
    for (const [index, source] of sources.entries()) {
      if (currentJob.cancelled) break;
      const label = (index + 1) + ' of ' + sources.length + ' · ';
      report(label + 'Decoding audio…', index / sources.length);
      source.error = '';
      try {
        const decoded = await decode(source.file);
        if (currentJob.cancelled) break;
        if (decoded.duration > maxDuration) throw new Error('Use a recording under 15 minutes or split this file into shorter clips.');
        if (decoded.duration < 0.05) throw new Error('This file contains too little audio to analyze.');
        const { mono, peaks } = getMono(decoded);
        source.waveform = peaks;
        if (source === previewSource) updatePlayer();
        const result = await analyze(currentJob.worker, {
          samples: mono, sampleRate: decoded.sampleRate, instrument: source.kind, sensitivity: level,
        }, value => report(label + 'Detecting notes and rhythm…', (index + value) / sources.length));
        if (currentJob.cancelled) break;
        source.result = result;
        completed++;
      } catch (error) {
        if (currentJob.cancelled) break;
        source.error = error.message ?? 'The file could not be transcribed.';
        failures++;
      } finally {
        currentJob.reject = null;
      }
    }
    if (currentJob.cancelled) byId('work-status').textContent = 'Transcription canceled.';
    else byId('work-status').textContent = completed + ' files transcribed. ' + failures + ' errors.';
  } catch (error) {
    const message = byId('import-message');
    message.textContent = error.message || 'Could not start the transcription worker.';
    message.hidden = false;
  } finally {
    currentJob.worker?.terminate();
    job = null;
    progressBox.hidden = true;
    updateSources();
    refreshTracks();
  }
}

transcribeButton.onclick = runTranscription;
byId('cancel-button').onclick = () => {
  if (!job) return;
  job.cancelled = true;
  job.worker?.terminate();
  job.reject?.(new Error('Transcription canceled.'));
  report('Canceling…', byId('progress').value);
};

function trackOptions() {
  return sources.flatMap(source => (source.result?.tracks ?? []).map((track, index) => ({
    id: source.id + '-' + index, source, track,
  })));
}

function refreshTracks() {
  const tracks = trackOptions();
  const previous = activeTrack?.id;
  const selected = tracks.find(entry => entry.id === previous)
    ?? tracks.find(entry => entry.track.notes.length)
    ?? tracks[0];
  const multipleFiles = sources.filter(source => source.result).length > 1;
  trackSelect.replaceChildren(...tracks.map(({ source, track, id }) => option(
    id, track.name + (multipleFiles ? ' · ' + source.file.name : ''),
  )));
  if (selected) trackSelect.value = selected.id;
  byId('track-count').textContent = tracks.length + (tracks.length === 1 ? ' part' : ' parts');
  setActive(selected ?? null);
}

trackSelect.onchange = () => setActive(trackOptions().find(entry => entry.id === trackSelect.value) ?? null);

function supportsTab(track) {
  return track?.type === 'cajon' || ['guitar', 'bass'].includes(track?.instrument);
}

function setActive(entry) {
  const changedTrack = activeTrack?.track !== entry?.track;
  activeTrack = entry;
  if (changedTrack) notePage = 0;
  if (entry) bpmInput.value = entry.source.bpmOverride ?? entry.source.result.bpm;
  if (!entry || mode === 'tab' && !supportsTab(entry.track)) mode = 'staff';
  setPreview(entry?.source ?? sources[0] ?? null);
  updateResults();
}

function settings(view = mode) {
  const beatsPerBar = Number(byId('meter').value);
  const grid = Number(byId('grid').value);
  const columns = beatsPerBar * grid;
  return {
    mode: view,
    bpm: Math.max(30, Math.min(300, Number(bpmInput.value) || 120)),
    beatsPerBar,
    grid,
    duration: activeTrack?.source.result.duration,
    measuresPerLine: columns >= 20 ? 2 : columns >= 12 ? 3 : 4,
  };
}

function updateResults() {
  const track = activeTrack?.track;
  const show = Boolean(track);
  const viewScore = show && mode !== 'notes';
  const description = byId('results-description');
  const caption = byId('part-caption');
  byId('track-bar').hidden = !show;
  byId('score-settings').hidden = !show;
  byId('export-controls').hidden = !show;
  byId('empty-score').hidden = show;
  byId('score-view').hidden = !viewScore;
  byId('follow-control').hidden = !viewScore;
  player.classList.toggle('has-score', viewScore);
  byId('note-editor').hidden = !show || viewScore;
  byId('tab-view').disabled = !supportsTab(track);
  byId('notes-view').disabled = !show;
  for (const view of ['staff', 'tab', 'notes']) {
    byId(view + '-view').setAttribute('aria-pressed', String(mode === view));
  }
  description.textContent = show ? activeTrack.source.file.name : 'Your sheet music and tabs appear here.';
  caption.hidden = !show;
  if (!show) {
    bpmInput.value = '120';
    notation.replaceChildren();
    lastScore = null;
    followedSystem = null;
    updatePlayhead();
    return;
  }
  const confidence = activeTrack.source.result.tempoConfidence;
  const tempo = activeTrack.source.bpmOverride !== null ? 'Manual tempo.' : confidence > 0.4 ? 'Estimated tempo.'
    : confidence > 0 ? 'Low-confidence tempo estimate.' : '120 BPM fallback. Adjust the tempo to match the recording.';
  const accuracy = track.type === 'cajon'
    ? 'Hits are mapped to slaptop cajon by attack and tone. Review the voice labels.'
    : track.source === 'mix'
      ? 'This part groups notes by pitch range. For instrument-specific results, import isolated stems.'
      : 'Review pitches and phrasing against the recording.';
  caption.textContent = [tempo, accuracy].join(' ');
  if (viewScore) paintScore(mode);
  else renderEditor();
  updatePlayhead();
}

function paintScore(view) {
  const { track } = activeTrack;
  const config = settings(view);
  byId('score-title').textContent = track.name + ' · ' + config.bpm + ' BPM · ' + config.beatsPerBar + '/4';
  byId('cajon-key').hidden = track.type !== 'cajon';
  const signature = JSON.stringify(config);
  if (lastScore?.track !== track || lastScore.signature !== signature) {
    renderNotation(notation, track, config);
    lastScore = { track, signature };
  }
}

for (const view of ['staff', 'tab', 'notes']) {
  byId(view + '-view').onclick = () => {
    mode = view;
    updateResults();
  };
}
bpmInput.onchange = () => {
  const value = settings().bpm;
  bpmInput.value = value;
  if (activeTrack) activeTrack.source.bpmOverride = value;
  updateResults();
};
byId('meter').onchange = updateResults;
byId('grid').onchange = updateResults;

function invalidateScore() {
  lastScore = null;
}

function numberInput(note, name, label, min, max, step) {
  const input = element('input');
  input.type = 'number';
  input.value = Number(note[name].toFixed(name === 'midi' ? 0 : 3));
  input.min = min;
  input.max = max;
  input.step = step;
  input.setAttribute('aria-label', label);
  input.onchange = () => {
    if (!input.validity.valid || input.value === '') {
      input.value = note[name];
      return;
    }
    note[name] = Number(input.value);
    invalidateScore();
  };
  return input;
}

function renderEditor() {
  const { track } = activeTrack;
  const cajon = track.type === 'cajon';
  const notes = track.notes;
  const count = notes.length;
  notePage = Math.min(notePage, Math.max(0, Math.ceil(count / pageSize) - 1));
  const start = notePage * pageSize;
  const end = Math.min(count, start + pageSize);
  byId('note-page-label').textContent = count ? (start + 1) + '–' + end + ' of ' + count + (cajon ? ' hits' : ' notes') : 'No detected notes';
  byId('pitch-heading').textContent = cajon ? 'Cajon voice' : 'Pitch (MIDI)';
  byId('add-note').textContent = cajon ? '+ Add hit' : '+ Add note';
  const rows = notes.slice(start, end).map((note, index) => {
    const position = start + index + 1;
    const row = element('tr');
    const time = numberInput(note, 'time', 'Start for event ' + position, 0, maxDuration, 0.001);
    const duration = numberInput(note, 'duration', 'Length for event ' + position, 0.001, maxDuration, 0.001);
    let pitch;
    if (cajon) {
      pitch = element('select');
      pitch.setAttribute('aria-label', 'Cajon voice for event ' + position);
      for (const voice of ['bass', 'mid', 'snare']) pitch.append(option(voice, voice[0].toUpperCase() + voice.slice(1)));
      pitch.value = note.voice;
      pitch.onchange = () => {
        note.voice = pitch.value;
        note.midi = voicePitches[pitch.value];
        invalidateScore();
      };
    } else {
      pitch = numberInput(note, 'midi', 'MIDI pitch for event ' + position, 0, 127, 1);
    }
    const remove = removeButton('Remove event ' + position);
    remove.onclick = () => {
      notes.splice(start + index, 1);
      invalidateScore();
      renderEditor();
      byId('add-note').focus();
    };
    for (const control of [time, duration, pitch, remove]) row.insertCell().append(control);
    return row;
  });
  byId('note-rows').replaceChildren(...rows);
  byId('note-pagination').hidden = count <= pageSize;
  byId('prev-notes').disabled = notePage === 0;
  byId('next-notes').disabled = end >= count;
}

byId('prev-notes').onclick = () => { notePage--; renderEditor(); };
byId('next-notes').onclick = () => { notePage++; renderEditor(); };
byId('add-note').onclick = () => {
  const { track } = activeTrack;
  const cajon = track.type === 'cajon';
  const note = {
    time: Math.round(audio.currentTime * 1000) / 1000,
    duration: cajon ? 0.1 : 0.25,
    midi: cajon ? voicePitches.bass : 60,
    velocity: 90,
  };
  if (cajon) note.voice = 'bass';
  track.notes.push(note);
  notePage = Math.floor((track.notes.length - 1) / pageSize);
  invalidateScore();
  renderEditor();
  byId('note-rows').lastElementChild?.querySelector('input')?.focus();
};

function download(data, suffix, mime) {
  const { track, source } = activeTrack;
  const stem = source.file.name.replace(/\.[^.]+$/, '');
  const detail = track.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const link = element('a');
  link.href = url;
  link.download = stem + '-' + detail + '.' + suffix;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const menu = byId('export-menu');
menu.addEventListener('click', event => {
  const format = event.target.closest('[data-export]')?.dataset.export;
  if (!format || !activeTrack) return;
  const { track } = activeTrack;
  const config = settings(mode === 'notes' ? 'staff' : mode);
  if (format === 'musicxml') download(toMusicXML(track, config), 'musicxml', 'application/xml');
  if (format === 'midi') download(toMidi(track, config), 'mid', 'audio/midi');
  if (format === 'txt') download(toText(track, config), 'txt', 'text/plain;charset=utf-8');
  menu.open = false;
});
document.addEventListener('click', event => {
  if (menu.open && !menu.contains(event.target)) menu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.open) {
    menu.open = false;
    menu.querySelector('summary').focus();
  }
});
byId('print-button').onclick = () => {
  if (!activeTrack) return;
  paintScore(mode === 'notes' ? 'staff' : mode);
  window.print();
};

updateSources();
updatePlayer();
