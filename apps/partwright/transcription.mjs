const ANALYSIS_RATE = 12000;
const PITCH_WINDOW = 4096;
const PITCH_HOP = 256;
const RHYTHM_WINDOW = 512;
const RHYTHM_HOP = 128;

const INSTRUMENTS = {
  bass: { name: 'Bass', range: [23, 67], polyphony: 2 },
  guitar: { name: 'Guitar', range: [39, 91], polyphony: 6 },
  keys: { name: 'Keys', range: [21, 106], polyphony: 8 },
  vocals: { name: 'Vocals', range: [34, 90], polyphony: 1 },
  other: { name: 'Other instrument', range: [23, 105], polyphony: 6 },
};

const CAJON_MIDI = { bass: 36, mid: 45, snare: 38 };

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function downsample(samples, rate) {
  if (rate <= ANALYSIS_RATE) return { pcm: samples, rate };

  const ratio = rate / ANALYSIS_RATE;
  const pcm = new Float32Array(Math.floor(samples.length / ratio));
  for (let index = 0; index < pcm.length; index++) {
    const from = index * ratio;
    const to = (index + 1) * ratio;
    const first = Math.floor(from);
    const last = Math.floor(to);
    let value = samples[first] * (first + 1 - from);
    for (let sample = first + 1; sample < last; sample++) value += samples[sample];
    if (last < samples.length) value += samples[last] * (to - last);
    pcm[index] = value / ratio;
  }
  return { pcm, rate: ANALYSIS_RATE };
}

function createSpectrum(size) {
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  const reversal = new Uint16Array(size);
  const window = new Float64Array(size);
  const cos = new Float64Array(size / 2);
  const sin = new Float64Array(size / 2);
  const magnitude = new Float64Array(size / 2 + 1);

  for (let index = 0; index < size; index++) {
    reversal[index] = (reversal[index >> 1] >> 1) | ((index & 1) * (size / 2));
    window[index] = 0.5 - 0.5 * Math.cos(2 * Math.PI * index / size);
  }
  for (let index = 0; index < size / 2; index++) {
    const angle = -2 * Math.PI * index / size;
    cos[index] = Math.cos(angle);
    sin[index] = Math.sin(angle);
  }

  return function spectrumAt(pcm, center) {
    const start = center - size / 2;
    imaginary.fill(0);
    for (let index = 0; index < size; index++) {
      real[reversal[index]] = (pcm[start + index] ?? 0) * window[index];
    }

    for (let width = 2; width <= size; width *= 2) {
      const half = width / 2;
      const step = size / width;
      for (let from = 0; from < size; from += width) {
        for (let offset = 0; offset < half; offset++) {
          const even = from + offset;
          const odd = even + half;
          const angle = offset * step;
          const twistedReal = real[odd] * cos[angle] - imaginary[odd] * sin[angle];
          const twistedImaginary = real[odd] * sin[angle] + imaginary[odd] * cos[angle];
          real[odd] = real[even] - twistedReal;
          imaginary[odd] = imaginary[even] - twistedImaginary;
          real[even] += twistedReal;
          imaginary[even] += twistedImaginary;
        }
      }
    }

    for (let bin = 0; bin < magnitude.length; bin++) {
      magnitude[bin] = Math.sqrt(real[bin] ** 2 + imaginary[bin] ** 2) / size;
    }
    return magnitude;
  };
}

function detectAttacks(pcm, rate, sensitivity, progress) {
  const spectrumAt = createSpectrum(RHYTHM_WINDOW);
  const previous = new Float64Array(RHYTHM_WINDOW / 2 + 1);
  const frameCount = Math.ceil(pcm.length / RHYTHM_HOP);
  const frames = [];
  const binWidth = rate / RHYTHM_WINDOW;
  const frameSeconds = RHYTHM_HOP / rate;
  const lastBin = Math.min(previous.length - 1, Math.floor(5400 / binWidth));
  let maximum = 0;

  for (let frame = 0; frame < frameCount; frame++) {
    const spectrum = spectrumAt(pcm, frame * RHYTHM_HOP);
    let low = 0;
    let mid = 0;
    let high = 0;
    let highSum = 0;
    let energy = 0;
    for (let bin = 1; bin <= lastBin; bin++) {
      const frequency = bin * binWidth;
      const magnitude = spectrum[bin];
      const flux = Math.max(0, magnitude - previous[bin]);
      previous[bin] = magnitude;
      energy += magnitude ** 2;
      if (frequency < 195) low += flux ** 2;
      else if (frequency < 1350) mid += flux ** 2;
      else {
        high += flux ** 2;
        highSum += flux;
      }
    }
    const strength = Math.sqrt(low + mid + high);
    const highSpread = high ? highSum ** 2 / high : 0;
    frames.push({ low, mid, high, highSpread, strength, energy: Math.sqrt(energy) });
    maximum = Math.max(maximum, strength);
    if (frame % 96 === 0) progress(frame / frameCount);
  }

  const attacks = [];
  if (maximum < 0.00005) return { attacks, frames, frameSeconds };

  const neighborhood = Math.max(4, Math.round(0.22 / frameSeconds));
  const closest = Math.max(2, Math.round(0.073 / frameSeconds));
  const sum = new Float64Array(frameCount + 1);
  for (let index = 0; index < frameCount; index++) sum[index + 1] = sum[index] + frames[index].strength;

  for (let index = 0; index < frameCount; index++) {
    const attack = frames[index];
    const start = Math.max(0, index - neighborhood);
    const end = Math.min(frameCount, index + neighborhood + 1);
    const nearbyMean = (sum[end] - sum[start] - attack.strength) / Math.max(1, end - start - 1);
    const limit = Math.max(maximum * (0.062 - 0.045 * sensitivity), nearbyMean * (3.1 - sensitivity));
    if (attack.strength < limit) continue;
    if (attack.strength <= (frames[index - 1]?.strength ?? -1)
      || attack.strength < (frames[index + 1]?.strength ?? -1)) continue;

    const candidate = { ...attack, index, time: index * frameSeconds };
    const previousAttack = attacks.at(-1);
    if (previousAttack && index - previousAttack.index < closest) {
      if (attack.strength > previousAttack.strength) attacks[attacks.length - 1] = candidate;
    } else {
      attacks.push(candidate);
    }
  }
  return { attacks, frames, frameSeconds };
}

function fitTempo(attacks, frameCount, frameSeconds) {
  if (attacks.length < 4) return { bpm: 120, tempoConfidence: 0 };

  const pulse = new Float64Array(frameCount);
  const maximum = attacks.reduce((peak, attack) => Math.max(peak, attack.strength), 0);
  for (const attack of attacks) {
    const weight = 0.52 + 0.48 * Math.sqrt(attack.strength / maximum);
    for (let offset = -3; offset <= 3; offset++) {
      const index = attack.index + offset;
      if (index >= 0 && index < frameCount) pulse[index] = Math.max(pulse[index], weight * (1 - Math.abs(offset) / 4));
    }
  }

  const minLag = Math.ceil(60 / (200 * frameSeconds));
  const maxLag = Math.floor(60 / (55 * frameSeconds));
  const scores = new Float64Array(maxLag + 2);
  let strongest = 0;
  let bestLag = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let agreement = 0;
    let firstEnergy = 0;
    let secondEnergy = 0;
    for (let index = lag; index < pulse.length; index++) {
      const first = pulse[index - lag];
      const second = pulse[index];
      agreement += first * second;
      firstEnergy += first ** 2;
      secondEnergy += second ** 2;
    }
    const correlation = agreement / Math.max(1, Math.sqrt(firstEnergy * secondEnergy));
    const tempo = 60 / (lag * frameSeconds);
    const preference = 1 - 0.16 * Math.abs(Math.log2(tempo / 116));
    const score = correlation * preference;
    scores[lag] = score;
    if (score > strongest) {
      strongest = score;
      bestLag = lag;
    }
  }

  if (strongest < 0.2) return { bpm: 120, tempoConfidence: 0 };
  const left = scores[bestLag - 1];
  const right = scores[bestLag + 1];
  const curvature = left - 2 * strongest + right;
  const correction = curvature < 0 ? clamp(0.5 * (left - right) / curvature, -0.5, 0.5) : 0;
  const bpm = Math.round(60 / ((bestLag + correction) * frameSeconds) * 10) / 10;
  return { bpm, tempoConfidence: Math.round(strongest * 100) / 100 };
}

function makeCajonTrack(attacks, frames, frameSeconds, duration, source) {
  const peakStrength = attacks.reduce((peak, attack) => Math.max(peak, attack.strength), 0);
  const notes = [];

  for (const attack of attacks) {
    const total = attack.low + attack.mid + attack.high;
    const lowShare = attack.low / total;
    const highShare = attack.high / total;
    let voice = 'mid';
    if (lowShare > 0.46) voice = 'bass';
    else if (highShare > 0.31) voice = 'snare';

    if (source === 'mix') {
      const before = frames[Math.max(0, attack.index - Math.round(0.045 / frameSeconds))].energy;
      const after = frames[Math.min(frames.length - 1, attack.index + Math.round(0.125 / frameSeconds))].energy;
      const decays = after < attack.energy * 0.56;
      const clearTransient = attack.strength > 0.29 * attack.energy && before < attack.energy * 0.87;
      // Wide high-frequency transients can be quieter than a simultaneous pitched note.
      const wideHighAttack = [frames[attack.index - 1], attack, frames[attack.index + 1]]
        .some(frame => frame && frame.high > total * 0.003 && frame.highSpread > 35);
      if (wideHighAttack) voice = 'snare';
      if (voice === 'mid' && !(clearTransient && decays)) continue;
      if (voice === 'bass' && !(clearTransient && (lowShare > 0.56 || decays))) continue;
      if (voice === 'snare' && !(clearTransient || highShare > 0.61)) continue;
    }

    const time = Math.max(0, attack.time - frameSeconds / 2);
    notes.push({
      time,
      duration: Math.min(0.12, duration - time),
      midi: CAJON_MIDI[voice],
      velocity: Math.round(44 + 73 * Math.sqrt(attack.strength / peakStrength)),
      voice,
    });
  }

  return { type: 'cajon', name: 'Slaptop Cajon', instrument: 'cajon', source, notes };
}

function collectPeaks(spectrum, binWidth, sensitivity) {
  const end = Math.min(spectrum.length - 2, Math.floor(4900 / binWidth));
  const start = Math.max(2, Math.floor(24 / binWidth));
  let maximum = 0;
  for (let bin = start; bin <= end; bin++) maximum = Math.max(maximum, spectrum[bin]);
  const minimum = Math.max(0.000045, maximum * (0.056 - 0.040 * sensitivity));
  const peaks = [];

  for (let bin = start; bin <= end; bin++) {
    const amplitude = spectrum[bin];
    if (amplitude < minimum || amplitude <= spectrum[bin - 1] || amplitude < spectrum[bin + 1]) continue;

    // A parabolic fit to the log spectrum estimates frequencies between FFT bins.
    const left = Math.log(Math.max(1e-12, spectrum[bin - 1]));
    const middle = Math.log(amplitude);
    const right = Math.log(Math.max(1e-12, spectrum[bin + 1]));
    const offset = clamp(0.5 * (left - right) / (left - 2 * middle + right), -0.5, 0.5);
    peaks.push({ frequency: (bin + offset) * binWidth, amplitude: Math.exp(middle - 0.25 * (left - right) * offset) });
  }
  return { peaks, maximum };
}

function harmonicPeak(peaks, frequency, tolerance) {
  let lower = 0;
  let upper = peaks.length;
  while (lower < upper) {
    const center = (lower + upper) >> 1;
    if (peaks[center].frequency < frequency) lower = center + 1;
    else upper = center;
  }
  let best;
  let distance = tolerance;
  for (let index = Math.max(0, lower - 1); index <= lower && index < peaks.length; index++) {
    const candidateDistance = Math.abs(peaks[index].frequency - frequency);
    if (candidateDistance < distance) {
      best = peaks[index];
      distance = candidateDistance;
    }
  }
  return best;
}

function getFramePitches(spectrum, binWidth, instrument, sensitivity) {
  const { peaks, maximum } = collectPeaks(spectrum, binWidth, sensitivity);
  const { range, polyphony } = INSTRUMENTS[instrument] ?? INSTRUMENTS.other;
  const candidates = [];

  for (const peak of peaks) {
    const exactMidi = 69 + 12 * Math.log2(peak.frequency / 440);
    const midi = Math.round(exactMidi);
    if (midi < range[0] || midi > range[1]) continue;

    let score = peak.amplitude;
    const harmonics = [];
    for (let harmonic = 2; harmonic <= 8; harmonic++) {
      const frequency = peak.frequency * harmonic;
      const partner = harmonicPeak(peaks, frequency, Math.max(binWidth * 1.2, frequency * 0.012));
      if (!partner) continue;
      harmonics.push(partner);
      score += partner.amplitude * 1.24 / Math.sqrt(harmonic);
    }
    candidates.push({ midi, score, peak, harmonics });
  }

  candidates.sort((first, second) => second.score - first.score);
  const notes = new Map();
  const used = new Set();
  const cutoff = Math.max(maximum * (0.22 - 0.155 * sensitivity), (candidates[0]?.score ?? 0) * (0.14 - 0.10 * sensitivity));

  for (const candidate of candidates) {
    if (candidate.score < cutoff || notes.size >= polyphony) break;
    if (used.has(candidate.peak) || notes.has(candidate.midi)) continue;
    notes.set(candidate.midi, candidate.score);
    used.add(candidate.peak);
    for (const harmonic of candidate.harmonics) {
      if (harmonic.amplitude < candidate.peak.amplitude * 0.90) used.add(harmonic);
    }
  }
  return notes;
}

function extractPitches(pcm, rate, instrument, sensitivity, progress) {
  const spectrumAt = createSpectrum(PITCH_WINDOW);
  const frameCount = Math.ceil(pcm.length / PITCH_HOP);
  const frameSeconds = PITCH_HOP / rate;
  const duration = pcm.length / rate;
  const active = new Map();
  const notes = [];

  function finish(midi, run) {
    const durationObserved = (run.last - run.first + 1) * frameSeconds;
    if (run.history.length < 4 || durationObserved < 0.078) return;

    // A centered FFT sees faint edges before attacks and after releases. Estimate
    // the playable span from the stronger portion of the note's spectral envelope.
    const first = run.history.find(point => point.strength >= run.peak * 0.25);
    const last = run.history.findLast(point => point.strength >= run.peak * 0.20);
    const edgeCorrection = Math.min(0.048, durationObserved * 0.19);
    const startsAtBoundary = first.index === 0 && first.strength >= run.peak * 0.40;
    const endsAtBoundary = last.index === frameCount - 1;
    const time = startsAtBoundary ? 0 : first.index * frameSeconds + edgeCorrection;
    const end = endsAtBoundary ? duration : Math.min(duration, (last.index + 1) * frameSeconds - edgeCorrection);
    if (end - time < 0.06) return;
    notes.push({ time, duration: end - time, midi, strength: run.peak });
  }

  for (let index = 0; index < frameCount; index++) {
    const spectrum = spectrumAt(pcm, index * PITCH_HOP);
    const pitches = getFramePitches(spectrum, rate / PITCH_WINDOW, instrument, sensitivity);
    for (const [midi, run] of active) {
      if (index - run.last <= 2) continue;
      finish(midi, run);
      active.delete(midi);
    }

    for (const [midi, strength] of pitches) {
      const run = active.get(midi);
      if (run) {
        run.last = index;
        run.peak = Math.max(run.peak, strength);
        run.history.push({ index, strength });
      } else {
        active.set(midi, { first: index, last: index, peak: strength, history: [{ index, strength }] });
      }
    }
    if (index % 48 === 0) progress(index / frameCount);
  }

  for (const [midi, run] of active) finish(midi, run);
  notes.sort((first, second) => first.time - second.time || first.midi - second.midi);
  return notes;
}

function pitchTrack(name, instrument, source, pitches) {
  const maxStrength = pitches.reduce((maximum, note) => Math.max(maximum, note.strength), 0);
  const notes = pitches.map(({ strength, ...note }) => ({
    ...note,
    velocity: Math.round(43 + 74 * Math.sqrt(strength / maxStrength)),
  }));
  return { type: 'pitched', name, instrument, source, notes };
}

function groupMix(pitches, cajon, sensitivity) {
  const threshold = 0.25 - sensitivity * 0.12;
  let firstHit = 0;
  const tonal = pitches.filter(note => {
    while (firstHit < cajon.notes.length && cajon.notes[firstHit].time < note.time - 0.11) firstHit++;
    if (note.duration >= threshold) return true;
    for (let index = firstHit; index < cajon.notes.length; index++) {
      const hit = cajon.notes[index];
      if (hit.time > note.time + 0.095) break;
      const matchingRange = hit.voice === 'mid'
        || (hit.voice === 'bass' && note.midi < 53)
        || (hit.voice === 'snare' && note.midi >= 66);
      if (matchingRange) return false;
    }
    return true;
  });

  let firstPitch = 0;
  const hits = cajon.notes.filter(hit => {
    while (firstPitch < tonal.length && tonal[firstPitch].time < hit.time - 0.075) firstPitch++;
    if (hit.voice !== 'bass') return true;
    for (let index = firstPitch; index < tonal.length; index++) {
      const note = tonal[index];
      if (note.time > hit.time + 0.095) break;
      if (note.midi < 53 && note.duration > 0.235) return false;
    }
    return true;
  });

  return [
    pitchTrack('Low register', 'bass', 'mix', tonal.filter(note => note.midi < 53)),
    pitchTrack('Middle register', 'guitar', 'mix', tonal.filter(note => note.midi >= 53 && note.midi < 70)),
    pitchTrack('High register', 'keys', 'mix', tonal.filter(note => note.midi >= 70)),
    { ...cajon, notes: hits },
  ];
}

/** Analyze mono PCM from a file the user supplied. Call inside a Web Worker for long files. */
export function transcribe({ samples, sampleRate, instrument = 'mix', sensitivity = 0.5 }, reportProgress = () => {}) {
  if (!(samples instanceof Float32Array) || !Number.isFinite(sampleRate) || sampleRate < 1000) {
    throw new TypeError('Expected mono audio samples and a valid sample rate.');
  }
  if (instrument !== 'mix' && instrument !== 'cajon' && !Object.hasOwn(INSTRUMENTS, instrument)) {
    throw new RangeError('Unrecognized transcription instrument.');
  }

  const level = Number.isFinite(sensitivity) ? clamp(sensitivity, 0, 1) : 0.5;
  const source = instrument === 'mix' ? 'mix' : 'stem';
  const duration = samples.length / sampleRate;
  const { pcm, rate } = downsample(samples, sampleRate);
  reportProgress(0.03);
  const { attacks, frames, frameSeconds } = detectAttacks(pcm, rate, level, value => reportProgress(0.03 + value * 0.29));
  const tempo = fitTempo(attacks, frames.length, frameSeconds);
  reportProgress(0.34);

  let tracks;
  if (instrument === 'cajon') {
    tracks = [makeCajonTrack(attacks, frames, frameSeconds, duration, source)];
  } else {
    const pitches = extractPitches(pcm, rate, instrument, level, value => reportProgress(0.34 + value * 0.65));
    tracks = instrument === 'mix'
      ? groupMix(pitches, makeCajonTrack(attacks, frames, frameSeconds, duration, source), level)
      : [pitchTrack(INSTRUMENTS[instrument].name, instrument, source, pitches)];
  }
  reportProgress(1);
  return { tracks, ...tempo, duration };
}
