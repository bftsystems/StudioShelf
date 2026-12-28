const PITCHES = [
  ['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0],
  ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0],
];
const DIATONIC = 'CDEFGAB';
const CAJON = [
  { voice: 'snare', label: 'Snare', midi: 38, step: 'D', octave: 5 },
  { voice: 'mid', label: 'Mid', midi: 45, step: 'B', octave: 4 },
  { voice: 'bass', label: 'Bass', midi: 36, step: 'G', octave: 4 },
];
const TUNINGS = {
  guitar: [64, 59, 55, 50, 45, 40],
  bass: [43, 38, 33, 28],
};
const PROGRAMS = { guitar: 25, bass: 33, keys: 0, vocals: 53, other: 0 };
const SVG_NS = 'http://www.w3.org/2000/svg';
const scorePlayback = new WeakMap();

function pitch(midi) {
  const [step, alter] = PITCHES[midi % 12];
  const octave = Math.floor(midi / 12) - 1;
  return { step, alter, octave, position: octave * 7 + DIATONIC.indexOf(step) };
}

function pitchName(midi) {
  const { step, alter, octave } = pitch(midi);
  return `${step}${alter ? '♯' : ''}${octave}`;
}

const between = (value, min, max) => Math.max(min, Math.min(max, value));

export function quantizeTrack(track, settings = {}) {
  const bpm = between(Number(settings.bpm) || 100, 20, 320);
  const beatsPerBar = between(Math.round(Number(settings.beatsPerBar) || 4), 1, 12);
  const grid = [1, 2, 3, 4, 8, 16].includes(Number(settings.grid)) ? Number(settings.grid) : 4;
  const measuresPerLine = between(Math.round(Number(settings.measuresPerLine) || 2), 1, 4);
  const stepSeconds = 60 / bpm / grid;
  const barSteps = beatsPerBar * grid;
  const isCajon = track.type === 'cajon' || track.instrument === 'cajon';
  const indexed = new Map();

  for (const note of track.notes ?? []) {
    if (!Number.isFinite(note.time) || note.time < 0) continue;
    const hit = CAJON.find((candidate) => candidate.voice === note.voice)
      ?? CAJON.find((candidate) => candidate.midi === note.midi);
    const midi = isCajon ? hit?.midi : Math.round(note.midi);
    if (!Number.isInteger(midi) || midi < 0 || midi > 127) continue;
    const start = Math.round(note.time / stepSeconds);
    const length = isCajon ? 1 : Math.max(1, Math.round((Number(note.duration) || stepSeconds) / stepSeconds));
    const velocity = Number(note.velocity) || 80;
    const key = `${start}:${midi}`;
    const previous = indexed.get(key);
    indexed.set(key, {
      start,
      length: Math.max(previous?.length ?? 0, length),
      velocity: Math.max(previous?.velocity ?? 0, velocity <= 1 ? velocity * 127 : velocity),
      midi,
      voice: isCajon ? hit.voice : undefined,
    });
  }

  const notes = [...indexed.values()].sort((a, b) => a.start - b.start || b.midi - a.midi);
  const following = new Map();
  for (const note of [...notes].reverse()) {
    const nextStart = following.get(note.midi);
    if (nextStart != null) note.length = Math.min(note.length, nextStart - note.start);
    following.set(note.midi, note.start);
  }

  const lastStep = notes.reduce((end, note) => Math.max(end, note.start + note.length), 0);
  const requestedSteps = Math.ceil(Math.max(0, Number(settings.duration) || 0) / stepSeconds);
  const measureCount = Math.max(1, Math.ceil(Math.max(lastStep, requestedSteps - 0.001) / barSteps));
  const tuning = !isCajon ? TUNINGS[track.instrument] : undefined;
  const mode = settings.mode === 'tab' && (tuning || isCajon) ? 'tab' : 'staff';
  const middle = [...notes].sort((a, b) => a.midi - b.midi)[Math.floor(notes.length / 2)]?.midi ?? 64;
  const clef = tuning ? (track.instrument === 'bass' ? 'F' : 'G') : middle < 57 ? 'F' : 'G';

  return { bpm, grid, beatsPerBar, measuresPerLine, stepSeconds, barSteps, isCajon,
    notes, measureCount, tuning, mode, clef, transposition: tuning ? 12 : 0 };
}

function positionsForTab(score) {
  const onsets = new Map();
  for (const note of score.notes) {
    if (!onsets.has(note.start)) onsets.set(note.start, []);
    onsets.get(note.start).push(note);
  }

  const positions = new Map();
  if (score.isCajon) {
    for (const note of score.notes) {
      const row = CAJON.findIndex((hit) => hit.voice === note.voice);
      positions.set(note, { row, mark: '×' });
    }
    return positions;
  }

  let lastFret = 3;
  const activeUntil = score.tuning.map(() => 0);
  for (const [start, notes] of onsets) {
    const candidates = notes.map((note) => score.tuning.flatMap((open, row) => {
      const fret = note.midi - open;
      return fret >= 0 && fret <= 24 ? [{ row, fret }] : [];
    }));
    let best;
    let bestCost = Infinity;
    const search = (index, used, choices, cost, lowFret, highFret) => {
      if (cost >= bestCost) return;
      if (index === notes.length) {
        const total = cost + (highFret > lowFret ? Math.max(0, highFret - lowFret - 3) * 6 : 0);
        if (total < bestCost) {
          bestCost = total;
          best = choices.slice();
        }
        return;
      }

      for (const position of candidates[index]) {
        const mask = 1 << position.row;
        if (used & mask) continue;
        const { fret, row } = position;
        const ringing = activeUntil[row] > start ? 5 : 0;
        choices.push(position);
        search(index + 1, used | mask, choices,
          cost + fret * 0.4 + (fret ? Math.abs(fret - lastFret) * 0.5 : 0) + ringing,
          fret ? Math.min(lowFret, fret) : lowFret, Math.max(highFret, fret));
        choices.pop();
      }

      choices.push(null);
      search(index + 1, used, choices, cost + 100, lowFret, highFret);
      choices.pop();
    };

    if (notes.length <= score.tuning.length) search(0, 0, [], 0, Infinity, 0);
    else {
      const used = new Set();
      best = candidates.map((options) => {
        const position = options.find((option) => !used.has(option.row));
        if (position) used.add(position.row);
        return position;
      });
    }

    const frets = [];
    notes.forEach((note, index) => {
      const position = best?.[index];
      if (!position) return;
      positions.set(note, { row: position.row, mark: String(position.fret), fret: position.fret });
      activeUntil[position.row] = note.start + note.length;
      if (position.fret) frets.push(position.fret);
    });
    if (frets.length) lastFret = frets.reduce((sum, fret) => sum + fret, 0) / frets.length;
  }
  return positions;
}

function noteValues(grid) {
  const bases = [
    [4, 'whole'], [2, 'half'], [1, 'quarter'], [0.5, 'eighth'],
    [0.25, '16th'], [0.125, '32nd'], [0.0625, '64th'],
  ];
  const values = bases.flatMap(([beats, type]) => {
    const length = beats * grid;
    if (!Number.isInteger(length) || length < 1) return [];
    return Number.isInteger(length * 1.5)
      ? [{ length: length * 1.5, type, dot: true }, { length, type, dot: false }]
      : [{ length, type, dot: false }];
  });
  if (grid === 3) values.push(
    { length: 2, type: 'quarter', triplet: true },
    { length: 1, type: 'eighth', triplet: true },
  );
  return values.sort((a, b) => b.length - a.length);
}

function splitRhythm(start, end, score, measureStart, accentSlow = true) {
  const segments = [];
  const values = noteValues(score.grid);
  for (let cursor = start; cursor < end;) {
    const remaining = end - cursor;
    const offset = cursor - measureStart;
    const toBeat = score.grid - offset % score.grid;
    const beginsOnBeat = offset % score.grid === 0;
    const result = values.find(({ length }) =>
      length <= remaining && (!accentSlow || beginsOnBeat || length <= toBeat));
    segments.push({ ...result, start: cursor });
    cursor += result.length;
  }
  return segments;
}

function groupVoices(score) {
  const groups = new Map();
  for (const note of score.notes) {
    const key = `${note.start}:${note.length}`;
    if (!groups.has(key)) groups.set(key, { start: note.start, end: note.start + note.length, notes: [] });
    groups.get(key).notes.push(note);
  }
  const voices = [];
  const ends = [];
  const ordered = [...groups.values()].sort((a, b) => a.start - b.start || b.end - a.end);
  for (const [index, group] of ordered.entries()) {
    if (score.isCajon) {
      const nextBeat = group.start + score.grid - group.start % score.grid;
      group.end = Math.min(nextBeat, ordered[index + 1]?.start ?? nextBeat);
    }
    let voice = ends.findIndex((end) => end <= group.start);
    if (voice < 0) {
      voice = voices.length;
      voices.push([]);
    }
    voices[voice].push(group);
    ends[voice] = group.end;
  }
  return voices.length ? voices : [[]];
}

function scoreMeasures(score) {
  const voices = groupVoices(score);
  const pointers = voices.map(() => 0);
  return Array.from({ length: score.measureCount }, (_, index) => {
    const start = index * score.barSteps;
    const end = start + score.barSteps;
    return voices.map((groups, voice) => {
      const measure = [];
      let cursor = start;
      let pointer = pointers[voice];
      const addRests = (from, to) => {
        if (from === start && to === end) {
          measure.push({ start, length: score.barSteps, type: 'whole', rest: true, fullMeasure: true });
          return;
        }
        measure.push(...splitRhythm(from, to, score, start).map((segment) => ({ ...segment, rest: true })));
      };

      while (pointer < groups.length && groups[pointer].start < end) {
        const group = groups[pointer];
        if (group.end <= start) {
          pointer += 1;
          continue;
        }
        const from = Math.max(start, group.start);
        const to = Math.min(end, group.end);
        if (cursor < from) addRests(cursor, from);
        for (const segment of splitRhythm(from, to, score, start)) {
          measure.push({
            ...segment,
            notes: group.notes,
            tieStop: segment.start > group.start,
            tieStart: segment.start + segment.length < group.end,
          });
        }
        cursor = to;
        if (to < group.end) break;
        pointer += 1;
      }
      pointers[voice] = pointer;
      if (cursor < end) addRests(cursor, end);
      return measure;
    });
  });
}

function tabLabels(score) {
  return score.isCajon
    ? CAJON.map(({ label }) => label)
    : score.tuning.map((midi) => pitchName(midi).replace(/-?\d+$/, ''));
}

function beatLabel(step, grid) {
  const sub = step % grid;
  if (!sub) return String(Math.floor(step / grid) + 1);
  if (grid === 3) return sub === 1 ? '+' : 'a';
  if (sub * 2 === grid) return '&';
  if (sub * 4 === grid) return 'e';
  if (sub * 4 === grid * 3) return 'a';
  return '·';
}

function buildTabMeasures(score, positions) {
  return score.notes.reduce((measures, note) => {
    const number = Math.floor(note.start / score.barSteps);
    const inMeasure = note.start % score.barSteps;
    const position = positions.get(note);
    if (!measures[number]) measures[number] = { hits: [], missing: [] };
    if (position) measures[number].hits.push({ ...position, inMeasure });
    else measures[number].missing.push({ inMeasure, note });
    return measures;
  }, []);
}

export function toText(track, settings = {}) {
  const score = quantizeTrack(track, settings);
  const lines = [track.name || 'Transcription', `${score.bpm} BPM · ${score.beatsPerBar}/4`, ''];

  if (score.mode === 'tab') {
    const positions = positionsForTab(score);
    const measures = buildTabMeasures(score, positions);
    const labels = ['Count', ...tabLabels(score)];
    const cellWidth = score.isCajon ? 2 : 3;
    const labelWidth = Math.max(...labels.map((label) => label.length));

    for (let first = 0; first < score.measureCount; first += score.measuresPerLine) {
      const rows = labels.map((label) => `${label.padEnd(labelWidth)} |`);
      const missing = [];
      const last = Math.min(first + score.measuresPerLine, score.measureCount);
      lines.push(`Measures ${first + 1}–${last}`);
      for (let index = first; index < last; index += 1) {
        const measure = measures[index];
        const cells = labels.map(() => Array(score.barSteps).fill(''));
        cells[0] = cells[0].map((_, step) => beatLabel(step, score.grid));
        for (const entry of measure?.hits ?? []) {
          cells[entry.row + 1][entry.inMeasure] = score.isCajon ? 'x' : entry.mark;
        }
        for (const entry of measure?.missing ?? []) {
          missing.push(`m${index + 1} beat ${(entry.inMeasure / score.grid + 1).toFixed(2)} ${pitchName(entry.note.midi)}`);
        }
        cells.forEach((row, rowIndex) => {
          const fill = rowIndex ? '-' : ' ';
          rows[rowIndex] += row.map((cell) => cell.padEnd(cellWidth, fill)).join('') + '|';
        });
      }
      lines.push(...rows);
      if (missing.length) lines.push(`Outside this tab fingering: ${missing.join(', ')}`);
      lines.push('');
    }

    if (score.isCajon) lines.push('x = hit. Snare = edge/slap · Mid = tone · Bass = low tone.');
    else lines.push(`Standard tuning, high to low: ${score.tuning.map(pitchName).join(' ')}.`);
  } else {
    lines.push('Measure\tBeat\tNote\tLength (beats)');
    for (const note of score.notes) {
      const measure = Math.floor(note.start / score.barSteps) + 1;
      const beat = note.start % score.barSteps / score.grid + 1;
      const label = score.isCajon ? CAJON.find((hit) => hit.voice === note.voice).label : pitchName(note.midi);
      lines.push(`${measure}\t${beat}\t${label}\t${note.length / score.grid}`);
    }
  }
  return lines.join('\n');
}

const xml = (value) => String(value).replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);

function musicClef(score) {
  if (score.mode === 'tab' && score.tuning) return '<clef><sign>TAB</sign><line>5</line></clef>';
  if (score.isCajon) return '<clef><sign>percussion</sign></clef>';
  return `<clef><sign>${score.clef}</sign><line>${score.clef === 'G' ? 2 : 4}</line></clef>`;
}

export function toMusicXML(track, settings = {}) {
  const score = quantizeTrack(track, settings);
  const measureVoices = scoreMeasures(score);
  const name = xml(track.name || 'Transcription');
  const guitarTab = score.mode === 'tab' && score.tuning;
  const positions = guitarTab ? positionsForTab(score) : null;
  const divisions = score.grid;
  const transpose = !guitarTab && score.transposition
    ? '<transpose><diatonic>0</diatonic><chromatic>0</chromatic><octave-change>-1</octave-change></transpose>'
    : '';
  let staffDetails = score.isCajon ? '<staff-details><staff-lines>3</staff-lines></staff-details>' : '';

  if (guitarTab) {
    const tunings = [...score.tuning].reverse().map((midi, index) => {
      const { step, alter, octave } = pitch(midi);
      return `<staff-tuning line="${index + 1}"><tuning-step>${step}</tuning-step>${alter ? `<tuning-alter>${alter}</tuning-alter>` : ''}<tuning-octave>${octave}</tuning-octave></staff-tuning>`;
    });
    staffDetails = `<staff-details><staff-lines>${score.tuning.length}</staff-lines>${tunings.join('')}</staff-details>`;
  }

  const attributes = `<attributes><divisions>${divisions}</divisions><time><beats>${score.beatsPerBar}</beats><beat-type>4</beat-type></time>${musicClef(score)}${staffDetails}${transpose}</attributes>`;
  const tempo = `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${score.bpm}</per-minute></metronome></direction-type><sound tempo="${score.bpm}"/></direction>`;
  const cajonInstruments = score.isCajon
    ? CAJON.map((hit) => `<score-instrument id="P1-${hit.voice}"><instrument-name>${hit.label}</instrument-name></score-instrument>`).join('')
      + CAJON.map((hit) => `<midi-instrument id="P1-${hit.voice}"><midi-channel>10</midi-channel><midi-unpitched>${hit.midi + 1}</midi-unpitched></midi-instrument>`).join('')
    : `<score-instrument id="P1-sound"><instrument-name>${name}</instrument-name></score-instrument><midi-instrument id="P1-sound"><midi-channel>1</midi-channel><midi-program>${(PROGRAMS[track.instrument] ?? 0) + 1}</midi-program></midi-instrument>`;
  const db = (value) => value ? '<dot/>' : '';
  const timeModification = (event) => event.triplet
    ? `<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes><normal-type>${event.type}</normal-type></time-modification>`
    : '';
  const measures = measureVoices.map((voices, index) => {
    const body = [index === 0 ? attributes + tempo : ''];
    voices.forEach((events, voice) => {
      if (voice) body.push(`<backup><duration>${score.barSteps}</duration></backup>`);
      for (const event of events) {
        if (event.rest) {
          body.push(`<note><rest${event.fullMeasure ? ' measure="yes"' : ''}/><duration>${event.length}</duration><voice>${voice + 1}</voice>${event.fullMeasure ? '' : `<type>${event.type}</type>${db(event.dot)}${timeModification(event)}`}</note>`);
          continue;
        }
        event.notes.forEach((note, indexInChord) => {
          let notePitch;
          let instrument = '';
          let notehead = '';
          if (score.isCajon) {
            const hit = CAJON.find((entry) => entry.voice === note.voice);
            notePitch = `<unpitched><display-step>${hit.step}</display-step><display-octave>${hit.octave}</display-octave></unpitched>`;
            instrument = `<instrument id="P1-${hit.voice}"/>`;
            if (hit.voice === 'snare') notehead = '<notehead>x</notehead>';
          } else {
            const { step, alter, octave } = pitch(note.midi + (guitarTab ? 0 : score.transposition));
            notePitch = `<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`;
          }

          const ties = [
            event.tieStop ? 'stop' : '',
            event.tieStart ? 'start' : '',
          ].filter(Boolean);
          const tied = ties.map((type) => `<tied type="${type}"/>`).join('');
          const technical = positions?.get(note);
          const tab = technical
            ? `<technical><string>${technical.row + 1}</string><fret>${technical.fret}</fret></technical>`
            : '';
          const notations = tied || tab ? `<notations>${tied}${tab}</notations>` : '';
          body.push('<note>' + (indexInChord ? '<chord/>' : '') + notePitch
            + `<duration>${event.length}</duration>` + ties.map((type) => `<tie type="${type}"/>`).join('')
            + instrument + `<voice>${voice + 1}</voice><type>${event.type}</type>${db(event.dot)}${timeModification(event)}`
            + notehead + notations + '</note>');
        });
      }
    });
    return `<measure number="${index + 1}">\n  ${body.join('\n  ')}\n</measure>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work><work-title>${name}</work-title></work>
  <part-list><score-part id="P1"><part-name>${name}</part-name>${cajonInstruments}</score-part></part-list>
  <part id="P1">
${measures.join('\n')}
  </part>
</score-partwise>\n`;
}

function variableLength(value) {
  const bytes = [value & 127];
  for (let left = value >>> 7; left; left >>>= 7) bytes.unshift((left & 127) | 128);
  return bytes;
}

export function toMidi(track, settings = {}) {
  const score = quantizeTrack(track, settings);
  const quarter = 480;
  const channel = score.isCajon ? 9 : 0;
  const tempo = Math.round(60_000_000 / score.bpm);
  const name = new TextEncoder().encode(String(track.name || 'Transcription'));
  const data = [
    0, 0xff, 0x03, ...variableLength(name.length), ...name,
    0, 0xff, 0x51, 3, (tempo >>> 16) & 255, (tempo >>> 8) & 255, tempo & 255,
    0, 0xff, 0x58, 4, score.beatsPerBar, 2, 24, 8,
  ];
  if (!score.isCajon) data.push(0, 0xc0 | channel, PROGRAMS[track.instrument] ?? 0);
  const events = score.notes.flatMap((note) => [
    { tick: note.start * quarter / score.grid, on: true, note },
    { tick: (note.start + note.length) * quarter / score.grid, on: false, note },
  ]);
  events.sort((a, b) => a.tick - b.tick || Number(a.on) - Number(b.on));
  let last = 0;
  for (const { tick, on, note } of events) {
    data.push(...variableLength(tick - last), (on ? 0x90 : 0x80) | channel, note.midi,
      on ? between(Math.round(note.velocity), 1, 127) : 0);
    last = tick;
  }
  const end = Math.max(last, score.measureCount * score.barSteps * quarter / score.grid);
  data.push(...variableLength(end - last), 0xff, 0x2f, 0);
  const length = data.length;
  return Uint8Array.from([
    77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, (quarter >>> 8) & 255, quarter & 255,
    77, 84, 114, 107, (length >>> 24) & 255, (length >>> 16) & 255, (length >>> 8) & 255, length & 255,
    ...data,
  ]);
}

function draw(parent, tag, attributes, content) {
  const node = parent.ownerDocument.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (content != null) node.textContent = content;
  parent.append(node);
  return node;
}

function line(svg, x1, y1, x2, y2, width = 1, color = 'currentColor') {
  return draw(svg, 'line', { x1, y1, x2, y2, stroke: color, 'stroke-width': width });
}

function label(svg, x, y, content, attributes = {}) {
  return draw(svg, 'text', { x, y, fill: 'currentColor', ...attributes }, content);
}

const scoreMute = 'var(--score-muted, #616976)';
const scorePaper = 'var(--score-paper, #fff)';
const playheadColor = 'var(--score-playhead, #5848c9)';

function systemSvg(container, width, height, description) {
  const svg = draw(container, 'svg', {
    class: 'notation-system',
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    role: 'img',
    'aria-label': description,
  });
  Object.assign(svg.style, {
    display: 'block',
    width: '100%',
    height: 'auto',
    color: 'var(--score-ink, #161d2a)',
    fontFamily: 'system-ui, sans-serif',
  });
  return svg;
}

function measureDimensions(score, first, last, left, cell) {
  const padding = 17;
  const barWidth = Math.max(150, score.barSteps * cell + padding * 2);
  const endX = left + (last - first) * barWidth;
  const barX = (index) => left + (index - first) * barWidth;
  const stepX = (index, inMeasure) => barX(index) + padding
    + inMeasure * (barWidth - 2 * padding) / score.barSteps;
  return { endX, barX, stepX };
}

function drawTab(container, score, layouts) {
  const tabs = buildTabMeasures(score, positionsForTab(score));
  const labels = tabLabels(score);
  const left = score.isCajon ? 59 : 41;
  const top = 39;
  const spacing = 17;
  const bottom = top + (labels.length - 1) * spacing;
  const notesMissing = tabs.some((bar) => bar?.missing.length);
  if (notesMissing) {
    const notice = container.ownerDocument.createElement('p');
    notice.className = 'notation-notice';
    notice.textContent = 'A diamond marks a note without a standard-tuning fret assignment. Its pitch is available in the staff and text exports.';
    container.append(notice);
  }

  for (let first = 0; first < score.measureCount; first += score.measuresPerLine) {
    const last = Math.min(first + score.measuresPerLine, score.measureCount);
    const { endX, barX, stepX } = measureDimensions(score, first, last, left, 16);
    const svg = systemSvg(container, endX + 12, bottom + 26, `Tab, measures ${first + 1} to ${last}`);
    layouts.push({ svg, last, top, bottom, endX, stepX });
    for (const [row, text] of labels.entries()) {
      const y = top + row * spacing;
      line(svg, left, y, endX, y, 0.8, scoreMute);
      label(svg, left - 8, y + 4, text, { 'text-anchor': 'end', 'font-size': 11, 'font-weight': 650 });
    }

    for (let index = first; index < last; index += 1) {
      line(svg, barX(index), top, barX(index), bottom, 1.1);
      label(svg, barX(index) + 3, 13, String(index + 1), { 'font-size': 9, fill: scoreMute });
      for (let step = 0; step < score.barSteps; step += 1) {
        if (score.grid > 4 && step % (score.grid / 4)) continue;
        const x = stepX(index, step);
        label(svg, x, 25, beatLabel(step, score.grid), {
          'text-anchor': 'middle', 'font-size': 8, fill: scoreMute,
          'font-weight': step % score.grid ? 450 : 700,
        });
      }
      for (const hit of tabs[index]?.hits ?? []) {
        const x = stepX(index, hit.inMeasure);
        const y = top + hit.row * spacing;
        const clear = hit.mark.length === 1 ? 12 : 17;
        draw(svg, 'rect', { x: x - clear / 2, y: y - 7.5, width: clear, height: 15, fill: scorePaper });
        label(svg, x, y + 4, hit.mark, { 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 750 });
      }
      for (const { inMeasure, note } of tabs[index]?.missing ?? []) {
        const mark = label(svg, stepX(index, inMeasure), bottom + 16, '◇', {
          'text-anchor': 'middle', 'font-size': 13, fill: scoreMute,
        });
        draw(mark, 'title', {}, pitchName(note.midi));
      }
    }
    line(svg, endX, top, endX, bottom, last === score.measureCount ? 2.4 : 1.1);
  }
}

function rest(svg, x, y, event) {
  if (event.type === 'whole' || event.type === 'half') {
    draw(svg, 'rect', {
      x: x - 5, y: event.type === 'whole' ? y - 12 : y - 4.5,
      width: 10, height: 4.5, fill: 'currentColor',
    });
  } else if (event.type === 'quarter') {
    draw(svg, 'path', {
      d: `M ${x - 3} ${y - 13} l 6 7 -4 5 4 6 q -7 -2 -4 6`,
      'stroke-width': 1.8, stroke: 'currentColor', fill: 'none', 'stroke-linecap': 'round',
    });
  } else {
    const flags = { eighth: 1, '16th': 2, '32nd': 3, '64th': 4 }[event.type] ?? 1;
    const start = y - (flags - 1) * 2.5;
    line(svg, x + 4, start - 7, x - 2, start + 10 + (flags - 1) * 4, 1.4);
    for (let index = 0; index < flags; index += 1) {
      const at = start - 6 + index * 5;
      draw(svg, 'circle', { cx: x - 3, cy: at, r: 2.1, fill: 'currentColor' });
      draw(svg, 'path', {
        d: `M ${x - 3} ${at + 1} q 3 5 6 -1`, stroke: 'currentColor', fill: 'none', 'stroke-width': 1.2,
      });
    }
  }
  if (event.dot) draw(svg, 'circle', { cx: x + 8, cy: y - 4, r: 1.5, fill: 'currentColor' });
}

function staffClef(svg, score, top, middle, first) {
  if (score.isCajon) {
    draw(svg, 'rect', { x: 17, y: middle - 7, width: 3.8, height: 14, fill: 'currentColor' });
    draw(svg, 'rect', { x: 23, y: middle - 7, width: 3.8, height: 14, fill: 'currentColor' });
  } else if (score.clef === 'G') {
    draw(svg, 'path', {
      d: 'M 14 51 C 29 55 30 39 20 37 C 10 35 8 50 20 54 C 32 58 40 48 35 39 C 29 27 10 32 8 43 C 5 55 18 66 31 62 C 47 57 40 39 34 29 C 28 19 24 9 29 3 C 34 -3 38 2 37 8 C 36 17 24 25 16 31 C 6 40 6 52 15 59 C 23 66 36 63 41 54 M 28 2 C 24 16 30 28 33 42 C 36 55 41 72 34 77 C 28 81 21 77 22 72 C 23 68 29 69 29 73',
      transform: `translate(10 ${top - 19}) scale(.63 .95)`,
      stroke: 'currentColor', 'stroke-width': 2.8, 'stroke-linecap': 'round', fill: 'none',
    });
  } else {
    draw(svg, 'path', {
      d: `M 12 ${top + 34} C 20 ${top + 31} 27 ${top + 24} 27 ${top + 15} C 27 ${top + 8} 20 ${top + 4} 15 ${top + 8} C 10 ${top + 11} 11 ${top + 17} 16 ${top + 17} C 19 ${top + 17} 21 ${top + 13} 18 ${top + 11} C 25 ${top + 9} 24 ${top + 24} 12 ${top + 34} Z`,
      fill: 'currentColor',
    });
    for (const offset of [7, 17]) draw(svg, 'circle', { cx: 31, cy: top + offset, r: 1.8, fill: 'currentColor' });
  }
  if (score.transposition) label(svg, 24, top + 62, '8', { 'font-size': 9, 'text-anchor': 'middle' });
  if (first === 0) {
    const attributes = { 'text-anchor': 'middle', 'font-family': 'Georgia, serif', 'font-size': 19, 'font-weight': 700 };
    label(svg, 53, middle - 1, String(score.beatsPerBar), attributes);
    label(svg, 53, middle + 15, '4', attributes);
  }
}

function drawHead(svg, note, x, y, event, info, accidentals) {
  const radiusX = 5.9;
  const hollow = event.type === 'whole' || event.type === 'half';
  if (note.voice === 'snare') {
    line(svg, x - 4, y - 4.5, x + 4, y + 4.5, 1.7);
    line(svg, x - 4, y + 4.5, x + 4, y - 4.5, 1.7);
  } else {
    draw(svg, 'ellipse', {
      cx: x, cy: y, rx: radiusX, ry: 3.9, transform: `rotate(-18 ${x} ${y})`,
      fill: hollow ? scorePaper : 'currentColor', stroke: 'currentColor', 'stroke-width': 1.45,
    });
  }

  if (!note.voice && !event.tieStop) {
    const prev = accidentals.get(info.position) ?? 0;
    if (prev !== info.alter) {
      label(svg, x - 10, y + 4, info.alter ? '♯' : '♮', { 'font-size': 13, 'text-anchor': 'end' });
    }
    accidentals.set(info.position, info.alter);
  }
  if (event.dot) draw(svg, 'circle', { cx: x + 9, cy: y - 3, r: 1.35, fill: 'currentColor' });
}

function drawStem(svg, heads, event, up) {
  if (event.type === 'whole') return;
  const top = heads.reduce((highest, head) => head.y < highest.y ? head : highest);
  const bottom = heads.reduce((lowest, head) => head.y > lowest.y ? head : lowest);
  const x = up ? Math.max(...heads.map((head) => head.x)) + 5 : Math.min(...heads.map((head) => head.x)) - 5;
  const stemY = up ? top.y - 28 : bottom.y + 28;
  line(svg, x, up ? bottom.y : top.y, x, stemY, 1.05);
  const flags = { eighth: 1, '16th': 2, '32nd': 3, '64th': 4 }[event.type] ?? 0;
  const direction = up ? 1 : -1;
  for (let index = 0; index < flags; index += 1) {
    const y = stemY + index * direction * 5;
    draw(svg, 'path', {
      d: `M ${x} ${y} q 2 ${direction * 4} 6 ${direction * 6} q 7 ${direction * 4} 1 ${direction * 11}`,
      fill: 'none', stroke: 'currentColor', 'stroke-width': 1.35,
    });
  }
}

function drawTie(svg, from, to, y, direction) {
  if (to - from < 3) return;
  draw(svg, 'path', {
    d: `M ${from} ${y} Q ${(from + to) / 2} ${y + direction * 7} ${to} ${y}`,
    fill: 'none', stroke: 'currentColor', 'stroke-width': 1.1,
  });
}

function drawStaff(container, score, layouts) {
  const measures = scoreMeasures(score);
  const lowest = score.clef === 'G' ? pitch(64).position : pitch(43).position;
  const upperLine = score.isCajon ? 4 : 8;
  const noteInfo = (note) => {
    if (!score.isCajon) {
      const info = pitch(note.midi + score.transposition);
      return { ...info, staffStep: info.position - lowest };
    }
    return { staffStep: (2 - CAJON.findIndex((hit) => hit.voice === note.voice)) * 2, alter: 0 };
  };

  for (let first = 0; first < score.measureCount; first += score.measuresPerLine) {
    const last = Math.min(first + score.measuresPerLine, score.measureCount);
    const positions = measures.slice(first, last).flat(2).flatMap((event) =>
      (event.notes ?? []).map((note) => noteInfo(note).staffStep));
    const top = 36 + Math.max(0, Math.max(upperLine, ...positions) - upperLine) * 6;
    const bottom = top + upperLine * 6;
    const height = bottom + 34 + Math.max(0, -Math.min(0, ...positions)) * 6;
    const middle = (top + bottom) / 2;
    const left = score.isCajon ? 78 : 68;
    const { endX, barX, stepX } = measureDimensions(score, first, last, left, 15);
    const svg = systemSvg(container, endX + 13, height, `Staff, measures ${first + 1} to ${last}`);
    layouts.push({ svg, last, top, bottom, endX, stepX });

    for (let step = 0; step <= upperLine; step += 2) {
      const y = bottom - step * 6;
      line(svg, 10, y, endX, y, 0.85, scoreMute);
    }
    staffClef(svg, score, top, middle, first);
    if (score.isCajon) {
      for (const [index, voice] of CAJON.entries()) {
        label(svg, left - 5, top + index * 12 - 2, voice.label, {
          'font-size': 8, 'text-anchor': 'end', fill: scoreMute, stroke: scorePaper,
          'stroke-width': 2, 'paint-order': 'stroke',
        });
      }
    }

    function xForPosition(step) {
      const measure = Math.floor(step / score.barSteps);
      if (measure >= last) return endX - 2;
      return stepX(measure, step % score.barSteps);
    }

    for (let index = first; index < last; index += 1) {
      line(svg, barX(index), top, barX(index), bottom, 1.0);
      label(svg, barX(index) + 2, top - 23, String(index + 1), { fill: scoreMute, 'font-size': 9 });
      const accidentalStates = new Map();
      const events = measures[index].flatMap((voice, voiceIndex) => voice.map((event) => ({ ...event, voiceIndex })));
      events.sort((a, b) => a.start - b.start || a.voiceIndex - b.voiceIndex);

      for (const event of events) {
        const x = xForPosition(event.start);
        if (event.rest) {
          if (!event.voiceIndex) {
            rest(svg, event.fullMeasure ? (barX(index) + barX(index + 1)) / 2 : x, middle, event);
            if (event.triplet) label(svg, x, top - 6, '3', { 'text-anchor': 'middle', 'font-size': 9 });
          }
          continue;
        }
        const notePositions = event.notes.map((note) => ({ note, info: noteInfo(note) }));
        const average = notePositions.reduce((sum, { info }) => sum + info.staffStep, 0) / notePositions.length;
        const up = measures[index].length > 1 ? event.voiceIndex % 2 === 0 : average < upperLine / 2;
        const heads = [];
        for (const [headIndex, { note, info }] of notePositions.entries()) {
          const { staffStep } = info;
          const y = bottom - staffStep * 6;
          const shift = headIndex && Math.abs(staffStep - notePositions[headIndex - 1].info.staffStep) === 1
            ? (up ? -6.5 : 6.5) : 0;
          const headX = x + shift + (event.voiceIndex ? Math.min(event.voiceIndex, 2) * 3 : 0);
          heads.push({ x: headX, y });
          for (let step = -2; step >= staffStep; step -= 2) {
            line(svg, headX - 8, bottom - step * 6, headX + 8, bottom - step * 6, 1.1);
          }
          for (let step = upperLine + 2; step <= staffStep; step += 2) {
            line(svg, headX - 8, bottom - step * 6, headX + 8, bottom - step * 6, 1.1);
          }
          drawHead(svg, note, headX, y, event, info, accidentalStates);

          const tieSide = up ? 1 : -1;
          if (event.tieStop && event.start === first * score.barSteps) {
            drawTie(svg, left + 1, headX - 3, y + tieSide * 6, tieSide);
          }
          if (event.tieStart) {
            drawTie(svg, headX + 3, xForPosition(event.start + event.length) - 3, y + tieSide * 6, tieSide);
          }
        }
        drawStem(svg, heads, event, up);
        if (event.triplet) {
          const upper = Math.min(top, ...heads.map((head) => head.y - (up ? 30 : 0)));
          label(svg, x, upper - 6, '3', { 'text-anchor': 'middle', 'font-size': 9 });
        }
      }
    }
    line(svg, endX, top, endX, bottom, last === score.measureCount ? 2.4 : 1);
  }
}

export function renderNotation(container, track, settings = {}) {
  const score = quantizeTrack(track, settings);
  const fragment = container.ownerDocument.createDocumentFragment();
  const layouts = [];
  if (!score.notes.length) {
    const notice = container.ownerDocument.createElement('p');
    notice.className = 'notation-notice';
    notice.textContent = 'No notes were detected for this part.';
    fragment.append(notice);
  } else if (score.mode === 'tab') {
    drawTab(fragment, score, layouts);
  } else {
    drawStaff(fragment, score, layouts);
  }
  container.replaceChildren(fragment);
  const { barSteps, measureCount, measuresPerLine, stepSeconds } = score;
  scorePlayback.set(container, { barSteps, measureCount, measuresPerLine, stepSeconds, layouts });
}

function playheadX(layout, step, barSteps) {
  const measure = Math.min(layout.last - 1, Math.floor(step / barSteps));
  const inMeasure = step - measure * barSteps;
  const finalSlot = barSteps - 1;
  if (inMeasure <= finalSlot) return layout.stepX(measure, inMeasure);

  // The final subdivision crosses the extra padding before the next bar.
  const from = layout.stepX(measure, finalSlot);
  const to = measure + 1 < layout.last ? layout.stepX(measure + 1, 0) : layout.endX - 2;
  return from + (to - from) * (inMeasure - finalSlot);
}

export function setPlaybackPosition(container, seconds) {
  const state = scorePlayback.get(container);
  if (!state?.layouts.length) return null;
  if (!Number.isFinite(seconds)) {
    if (state.visible) {
      state.cursor.setAttribute('visibility', 'hidden');
      state.visible = false;
    }
    return null;
  }

  const { barSteps, measureCount, measuresPerLine, stepSeconds, layouts } = state;
  const step = between(seconds / stepSeconds, 0, measureCount * barSteps);
  const index = Math.min(layouts.length - 1, Math.floor(step / (measuresPerLine * barSteps)));
  const layout = layouts[index];

  if (state.svg !== layout.svg) {
    if (state.cursor) {
      layout.svg.append(state.cursor);
    } else {
      state.cursor = draw(layout.svg, 'g', {
        class: 'notation-playhead', 'aria-hidden': 'true', 'pointer-events': 'none',
      });
      state.cursorLine = draw(state.cursor, 'line', {
        x1: 0, y1: -5, x2: 0, y2: 0, stroke: playheadColor,
        'stroke-width': 1.7, 'stroke-opacity': 0.8, 'stroke-linecap': 'round',
        'vector-effect': 'non-scaling-stroke',
      });
      draw(state.cursor, 'path', { d: 'M -4.5 -11 H 4.5 L 0 -4 Z', fill: playheadColor });
    }
    state.svg = layout.svg;
    state.cursorLine.setAttribute('y2', layout.bottom - layout.top + 6);
  }

  if (!state.visible) {
    state.cursor.setAttribute('visibility', 'visible');
    state.visible = true;
  }
  state.cursor.setAttribute('transform', `translate(${playheadX(layout, step, barSteps)} ${layout.top})`);
  return layout.svg;
}
