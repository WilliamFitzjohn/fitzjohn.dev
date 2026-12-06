import { useEffect, useRef, useState } from 'react';
import { BsPauseFill, BsPlayFill, BsUpload } from 'react-icons/bs';
import './styles/WaveformTool.css';

const BUCKET_COUNT = 4096;
const RULER_HEIGHT = 26;
const LANE_PADDING = 6;
const TICK_SPACING = 90;
const SEEK_STEP = 5;
const TICK_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
const MIN_SPAN_SECONDS = 0.1;
const MIN_FREQ_RANGE = 0.003;
const ZOOM_SENSITIVITY = 0.0015;
const ZOOM_STEP = 1.5;
const DRAG_THRESHOLD = 4;
const FOLLOW_LEAD = 0.1;
const DECODE_BYTE_LIMIT = 1.2e9;
const ANALYSIS_DEBOUNCE_MS = 120;
const SLICE_BUDGET_MS = 12;
const PROGRESS_UPDATE_MS = 100;
const AXIS_LOW_HZ = 0.1;
const MIN_ANALYSIS_RATE = 256;
const MIN_FFT = 256;
const MAX_FFT = 16384;
const TILE_MAX_COLUMNS = 1600;
const TILE_ROWS = 768;
const SEGMENT_SECONDS = 30;
const SPEC_FLOOR_DB = -110;
const FREQ_TICKS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
const DETAIL_OPTIONS = [['Coarser', 0.5], ['Auto', 1], ['Finer', 2], ['Finest', 4]];
const BAND_PRESETS = {
    infra: { label: 'Infrasound 0.1–20 Hz', low: 0.1, high: 20 },
    bass: { label: 'Bass 10–500 Hz', low: 10, high: 500 },
    low: { label: 'Low 1 Hz–2 kHz', low: 1, high: 2000 }
};
const DEFAULT_CUSTOM_BAND = { low: 10, high: 500 };
const UNPLAYED_COLOUR = 'rgba(255, 255, 255, 0.28)';
const CENTRE_COLOUR = 'rgba(255, 255, 255, 0.12)';
const RULER_COLOUR = 'rgba(255, 255, 255, 0.15)';
const LABEL_COLOUR = 'rgba(255, 255, 255, 0.5)';
const VIEWS = [['spectrogram', 'Spectrogram'], ['waveform', 'Waveform']];
const COLOUR_STOPS = [
    [0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99],
    [212, 72, 66], [245, 125, 21], [250, 193, 39], [252, 255, 164]
];

const COLOUR_LUT = new Uint8ClampedArray(256 * 3);
(function buildColourLut() {
    for (let level = 0; level < 256; level++) {
        const position = (level / 255) * (COLOUR_STOPS.length - 1);
        const index = Math.min(Math.floor(position), COLOUR_STOPS.length - 2);
        const fraction = position - index;
        for (let channel = 0; channel < 3; channel++) {
            const from = COLOUR_STOPS[index][channel];
            const to = COLOUR_STOPS[index + 1][channel];
            COLOUR_LUT[level * 3 + channel] = Math.round(from + (to - from) * fraction);
        }
    }
})();

const FFT_PLANS = new Map();

// Twiddle factors and bit-reversal order depend only on size, so each size is built once.
function getFftPlan(size) {
    if (FFT_PLANS.has(size)) return FFT_PLANS.get(size);
    const bits = Math.log2(size);
    const bitrev = new Uint32Array(size);
    for (let i = 0; i < size; i++) {
        let reversed = 0;
        for (let b = 0, n = i; b < bits; b++, n >>= 1) {
            reversed = (reversed << 1) | (n & 1);
        }
        bitrev[i] = reversed;
    }
    const cos = new Float64Array(size / 2);
    const sin = new Float64Array(size / 2);
    for (let k = 0; k < size / 2; k++) {
        cos[k] = Math.cos((2 * Math.PI * k) / size);
        sin[k] = -Math.sin((2 * Math.PI * k) / size);
    }
    const window = new Float64Array(size);
    for (let n = 0; n < size; n++) {
        window[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / size);
    }
    const plan = { size, bitrev, cos, sin, window };
    FFT_PLANS.set(size, plan);
    return plan;
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const pow2Floor = (value) => 2 ** Math.floor(Math.log2(Math.max(value, 1)));
const pow2Ceil = (value) => 2 ** Math.ceil(Math.log2(Math.max(value, 1)));

function formatTime(seconds, decimals = 0) {
    const scale = 10 ** decimals;
    const units = Math.max(0, Math.floor(seconds * scale + 1e-9));
    const whole = Math.floor(units / scale);
    const fraction = decimals ? `.${String(units % scale).padStart(decimals, '0')}` : '';
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const secs = String(whole % 60).padStart(2, '0');
    const base = hours > 0
        ? `${hours}:${String(minutes).padStart(2, '0')}:${secs}`
        : `${minutes}:${secs}`;
    return base + fraction;
}

function frequencyLabel(freq) {
    return freq >= 1000 ? `${freq / 1000} kHz` : `${freq} Hz`;
}

function sizeLabel(bytes) {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function channelLabel(count) {
    if (count === 1) return 'Mono';
    if (count === 2) return 'Stereo';
    return `${count} channels`;
}

function peakLabel(peak) {
    if (peak <= 0) return 'Silent';
    return `${(20 * Math.log10(peak)).toFixed(1)} dBFS`;
}

function analysisLabel(plan) {
    const bin = plan.binHz < 1 ? plan.binHz.toFixed(2) : plan.binHz.toFixed(1);
    const frame = plan.frameSeconds >= 1
        ? `${plan.frameSeconds.toFixed(1)} s`
        : `${Math.round(plan.frameSeconds * 1000)} ms`;
    return `${bin} Hz bins · ${frame} frames · ${(plan.rate / 1000).toFixed(1)} kHz analysis`;
}

// The frequency axis is logarithmic from AXIS_LOW_HZ to Nyquist. Viewport frequencies are fractions of that axis.
function freqAtFraction(axis, fraction) {
    return axis.low * Math.pow(axis.high / axis.low, fraction);
}

function fractionOfFreq(axis, freq) {
    return Math.log(freq / axis.low) / Math.log(axis.high / axis.low);
}

// Viewport: `start`/`span` are seconds; `fLow`/`fHigh` are fractions of the frequency axis.
function fullViewport(duration) {
    return { start: 0, span: duration, fLow: 0, fHigh: 1 };
}

function isTimeZoomed(vp, duration) {
    return vp.span < duration - 1e-6;
}

function isFreqZoomed(vp) {
    return vp.fLow > 1e-6 || vp.fHigh < 1 - 1e-6;
}

// `anchor` is the 0-1 position across the view that should stay still while zooming.
function zoomTime(vp, duration, anchor, factor) {
    const span = clamp(vp.span * factor, Math.min(MIN_SPAN_SECONDS, duration), duration);
    const pivot = vp.start + anchor * vp.span;
    return { ...vp, span, start: clamp(pivot - anchor * span, 0, duration - span) };
}

function panTime(vp, duration, seconds) {
    return { ...vp, start: clamp(vp.start + seconds, 0, duration - vp.span) };
}

// `position` is 0 at the bottom of the view and 1 at the top.
function zoomFrequency(vp, position, factor) {
    const range = vp.fHigh - vp.fLow;
    const newRange = clamp(range * factor, MIN_FREQ_RANGE, 1);
    const pivot = vp.fLow + position * range;
    const fLow = clamp(pivot - position * newRange, 0, 1 - newRange);
    return { ...vp, fLow, fHigh: fLow + newRange };
}

function panFrequency(vp, fraction) {
    const range = vp.fHigh - vp.fLow;
    const fLow = clamp(vp.fLow + fraction, 0, 1 - range);
    return { ...vp, fLow, fHigh: fLow + range };
}

// Chooses the analysis rate and FFT length for the visible region.
// Bins are sized to about one per visible row (scaled by Detail). The window is capped at 1/32 of the view
// (scaled by Detail), so a short slice never gets windows long enough to smear it in time.
function planAnalysis(vp, nyquist, nativeRate, rowsPx, detail) {
    const axis = { low: AXIS_LOW_HZ, high: nyquist };
    const fLoHz = freqAtFraction(axis, vp.fLow);
    const fHiHz = freqAtFraction(axis, vp.fHigh);
    const centre = Math.sqrt(fLoHz * fHiHz);
    const rowWidth = centre * (Math.pow(fHiHz / fLoHz, 1 / rowsPx) - 1);
    const targetBin = rowWidth / (2 * detail);
    const rate = Math.min(nativeRate, Math.max(MIN_ANALYSIS_RATE, pow2Ceil(fHiHz * 8)));
    const native = rate === nativeRate;
    const timeCap = (rate * vp.span * detail) / 32;
    const fft = clamp(pow2Floor(Math.min(rate / targetBin, timeCap)), MIN_FFT, MAX_FFT);
    return {
        native,
        rate,
        fft,
        binHz: rate / fft,
        frameSeconds: fft / rate,
        passHz: fHiHz * 1.1,
        fLoHz,
        fHiHz
    };
}

// Min/max buckets for the waveform view, built in slices so loading a long file doesn't stall the page.
function* peaksJob(buffer) {
    const channels = [];
    let peak = 0;

    for (let c = 0; c < buffer.numberOfChannels; c++) {
        const data = buffer.getChannelData(c);
        const size = Math.ceil(data.length / BUCKET_COUNT);
        const count = Math.ceil(data.length / size);
        const mins = new Float32Array(count);
        const maxs = new Float32Array(count);

        for (let b = 0; b < count; b++) {
            let low = 0;
            let high = 0;
            const end = Math.min(data.length, (b + 1) * size);
            for (let i = b * size; i < end; i++) {
                const value = data[i];
                if (value < low) low = value;
                if (value > high) high = value;
            }
            mins[b] = low;
            maxs[b] = high;
            peak = Math.max(peak, -low, high);
            if ((b & 63) === 63) yield;
        }

        channels.push({ mins, maxs });
    }

    return { channels, peak };
}

function fft(re, im, plan) {
    const { size, bitrev, cos, sin } = plan;
    for (let i = 0; i < size; i++) {
        const j = bitrev[i];
        if (j > i) {
            [re[i], re[j]] = [re[j], re[i]];
            [im[i], im[j]] = [im[j], im[i]];
        }
    }

    for (let span = 2; span <= size; span <<= 1) {
        const half = span >> 1;
        const step = size / span;
        for (let start = 0; start < size; start += span) {
            for (let k = 0; k < half; k++) {
                const c = cos[k * step];
                const s = sin[k * step];
                const a = start + k;
                const b = a + half;
                const xRe = re[b] * c - im[b] * s;
                const xIm = re[b] * s + im[b] * c;
                re[b] = re[a] - xRe;
                im[b] = im[a] - xIm;
                re[a] += xRe;
                im[a] += xIm;
            }
        }
    }
}

function sinc(x) {
    if (x === 0) return 1;
    const y = Math.PI * x;
    return Math.sin(y) / y;
}

// Windowed-sinc resampler (Blackman window), run as a sliced job so long segments don't block the page.
// The cutoff sits between the band top and half the target rate, so content that would fold back is removed first.
function* resampleJob(buffer, toRate, passHz, t0, count) {
    const fromRate = buffer.sampleRate;
    const phases = 256;
    const passNorm = passHz / fromRate;
    const stopNorm = Math.min(0.5, toRate / 2 / fromRate);
    const cutoff = (passNorm + stopNorm) / 2;
    // A Blackman window's transition band is about 5.5 / taps cycles per sample.
    const transition = Math.max(stopNorm - passNorm, 0.002);
    const half = Math.ceil(2.75 / transition);
    const taps = half * 2;

    const kernel = new Float64Array(phases * taps);
    for (let p = 0; p < phases; p++) {
        const frac = p / phases;
        let sum = 0;
        for (let j = 0; j < taps; j++) {
            const x = j - half + 1 - frac;
            const t = x / half;
            const window = Math.abs(t) < 1
                ? 0.42 + 0.5 * Math.cos(Math.PI * t) + 0.08 * Math.cos(2 * Math.PI * t)
                : 0;
            const value = 2 * cutoff * sinc(2 * cutoff * x) * window;
            kernel[p * taps + j] = value;
            sum += value;
        }
        for (let j = 0; j < taps; j++) {
            kernel[p * taps + j] /= sum;
        }
    }

    const output = new Float32Array(count);
    const scale = 1 / buffer.numberOfChannels;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
        const input = buffer.getChannelData(c);
        for (let k = 0; k < count; k++) {
            const position = (t0 + k / toRate) * fromRate;
            const base = Math.floor(position);
            const row = Math.floor((position - base) * phases) * taps;
            const first = base - half + 1;
            let acc = 0;
            if (first >= 0 && first + taps <= input.length) {
                for (let j = 0; j < taps; j++) {
                    acc += kernel[row + j] * input[first + j];
                }
            } else {
                for (let j = 0; j < taps; j++) {
                    const index = first + j;
                    if (index >= 0 && index < input.length) {
                        acc += kernel[row + j] * input[index];
                    }
                }
            }
            output[k] += acc * scale;
            if ((k & 2047) === 2047) yield;
        }
    }
    return output;
}

// Builds the spectrogram for the visible region one column at a time, yielding between columns.
function* ensureSegment(buffer, plan, tFrom, margin, segRef) {
    const t0 = Math.max(0, tFrom);
    const t1 = Math.min(buffer.duration, t0 + Math.max(SEGMENT_SECONDS, 4 * margin));
    const count = Math.max(1, Math.ceil((t1 - t0) * plan.rate));
    const samples = yield* resampleJob(buffer, plan.rate, plan.passHz, t0, count);
    const seg = { rate: plan.rate, passHz: plan.passHz, t0, t1: t0 + count / plan.rate, channels: [samples] };
    segRef.current = seg;
    return seg;
}

function segmentCovers(seg, plan, buffer, t, margin) {
    if (!seg || seg.rate !== plan.rate || seg.passHz !== plan.passHz) return false;
    return seg.t0 <= t - margin && (t + margin <= seg.t1 || seg.t1 >= buffer.duration - 1e-6);
}

// Builds the spectrogram for the visible region one column at a time. Resampled audio is produced
// in SEGMENT_SECONDS blocks as the columns need it, so the first columns appear without waiting for the whole view.
function* analysisJob(buffer, plan, tile, segRef) {
    const N = plan.fft;
    const fftPlan = getFftPlan(N);
    const bins = N / 2;
    const margin = N / (2 * plan.rate) + 0.01;
    const nativeSeg = plan.native ? {
        rate: buffer.sampleRate,
        t0: 0,
        t1: buffer.duration,
        channels: Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c))
    } : null;
    let seg = nativeSeg ?? segRef.current;
    const rate = plan.rate;
    const binHz = rate / N;
    const axis = { low: tile.fLoHz, high: tile.fHiHz };

    const rowLow = new Uint32Array(TILE_ROWS);
    const rowHigh = new Uint32Array(TILE_ROWS);
    const rowPos = new Float64Array(TILE_ROWS);
    const rowInterp = new Uint8Array(TILE_ROWS);
    for (let y = 0; y < TILE_ROWS; y++) {
        const top = 1 - y / TILE_ROWS;
        const bottom = 1 - (y + 1) / TILE_ROWS;
        const low = freqAtFraction(axis, bottom) / binHz;
        const high = freqAtFraction(axis, top) / binHz;
        if (high - low < 1) {
            rowInterp[y] = 1;
            rowPos[y] = freqAtFraction(axis, (top + bottom) / 2) / binHz;
        } else {
            rowLow[y] = Math.min(bins - 1, Math.floor(low));
            rowHigh[y] = Math.min(bins, Math.ceil(high));
        }
    }

    const re = new Float64Array(N);
    const im = new Float64Array(N);
    const magnitudes = new Float64Array(bins);
    const column = tile.ctx.createImageData(1, TILE_ROWS);

    for (let col = 0; col < tile.cols; col++) {
        const t = tile.start + ((col + 0.5) * tile.span) / tile.cols;
        if (!plan.native && !segmentCovers(seg, plan, buffer, t, margin)) {
            seg = yield* ensureSegment(buffer, plan, t - margin, margin, segRef);
        }
        const { channels } = seg;
        const length = channels[0].length;
        const nch = channels.length;
        const first = Math.round((t - seg.t0) * rate) - N / 2;
        for (let n = 0; n < N; n++) {
            const index = first + n;
            let sample = 0;
            if (index >= 0 && index < length) {
                for (let c = 0; c < nch; c++) {
                    sample += channels[c][index];
                }
                sample /= nch;
            }
            re[n] = sample * fftPlan.window[n];
            im[n] = 0;
        }

        fft(re, im, fftPlan);
        for (let bin = 0; bin < bins; bin++) {
            magnitudes[bin] = Math.sqrt(re[bin] * re[bin] + im[bin] * im[bin]);
        }

        for (let y = 0; y < TILE_ROWS; y++) {
            let magnitude = 0;
            if (rowInterp[y]) {
                const position = rowPos[y];
                const k = Math.floor(position);
                const a = magnitudes[Math.min(k, bins - 1)];
                const b = magnitudes[Math.min(k + 1, bins - 1)];
                magnitude = a + (b - a) * (position - k);
            } else {
                for (let bin = rowLow[y]; bin < rowHigh[y]; bin++) {
                    if (magnitudes[bin] > magnitude) magnitude = magnitudes[bin];
                }
            }
            // A full-scale sine at any bin measures N / 4 with this window, which maps to 0 dB.
            const db = 20 * Math.log10(magnitude / (N / 4) + 1e-12);
            const level = clamp(Math.round(((db - SPEC_FLOOR_DB) / -SPEC_FLOOR_DB) * 255), 0, 255);
            const offset = y * 4;
            column.data[offset] = COLOUR_LUT[level * 3];
            column.data[offset + 1] = COLOUR_LUT[level * 3 + 1];
            column.data[offset + 2] = COLOUR_LUT[level * 3 + 2];
            column.data[offset + 3] = 255;
        }
        tile.ctx.putImageData(column, col, 0);
        yield;
    }
}

// Runs a generator in short slices so each slice stays under the frame budget.
function runSliced(job, isCurrent, onProgress, onDone, onError) {
    const step = () => {
        if (!isCurrent()) {
            job.return();
            return;
        }
        try {
            const deadline = performance.now() + SLICE_BUDGET_MS;
            let result = job.next();
            while (!result.done && performance.now() < deadline) {
                result = job.next();
            }
            if (result.done) {
                onDone(result.value);
                return;
            }
            onProgress();
            setTimeout(step, 0);
        } catch (err) {
            onError();
        }
    };
    step();
}

function readTag(view, offset) {
    if (offset + 4 > view.byteLength) return '';
    return String.fromCharCode(
        view.getUint8(offset),
        view.getUint8(offset + 1),
        view.getUint8(offset + 2),
        view.getUint8(offset + 3)
    );
}

function parseWav(view, fileSize) {
    if (readTag(view, 0) !== 'RIFF' || readTag(view, 8) !== 'WAVE') return null;
    let offset = 12;
    while (offset + 8 <= view.byteLength) {
        const id = readTag(view, offset);
        const size = view.getUint32(offset + 4, true);
        if (id === 'fmt ' && offset + 24 <= view.byteLength) {
            const channels = view.getUint16(offset + 10, true);
            const sampleRate = view.getUint32(offset + 12, true);
            const byteRate = view.getUint32(offset + 16, true);
            return { sampleRate, channels, duration: byteRate ? fileSize / byteRate : 0 };
        }
        offset += 8 + size + (size % 2);
    }
    return null;
}

// STREAMINFO follows the 4-byte 'fLaC' marker and the 4-byte block header; its sample rate starts 10 bytes in.
function parseFlac(view) {
    if (readTag(view, 0) !== 'fLaC' || view.byteLength < 26) return null;
    const base = 18;
    const b = (i) => view.getUint8(base + i);
    const sampleRate = (b(0) << 12) | (b(1) << 4) | (b(2) >> 4);
    const channels = ((b(2) >> 1) & 0x07) + 1;
    const totalSamples = (b(3) & 0x0f) * 0x100000000 + (((b(4) << 24) >>> 0) + (b(5) << 16) + (b(6) << 8) + b(7));
    return { sampleRate, channels, duration: sampleRate ? totalSamples / sampleRate : 0 };
}

async function readAudioFormat(file) {
    const head = new DataView(await file.slice(0, 65536).arrayBuffer());
    return parseWav(head, file.size) ?? parseFlac(head);
}

// Browsers that reject the sampleRate option fall back to their default rate.
function createDecodeContext(sampleRate) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (sampleRate) {
        try {
            return new AudioContextClass({ sampleRate });
        } catch (err) {
            return new AudioContextClass();
        }
    }
    return new AudioContextClass();
}

function strokeColumns(ctx, channel, mid, amplitude, fromX, toX, colour, firstBucket, bucketsPerPixel) {
    const { mins, maxs } = channel;
    const count = mins.length;

    ctx.strokeStyle = colour;
    ctx.beginPath();
    for (let x = fromX; x < toX; x++) {
        const start = Math.floor(firstBucket + x * bucketsPerPixel);
        if (start >= count) break;
        const end = Math.min(count, Math.max(start + 1, Math.floor(firstBucket + (x + 1) * bucketsPerPixel)));
        let low = 0;
        let high = 0;
        for (let b = Math.max(0, start); b < end; b++) {
            if (mins[b] < low) low = mins[b];
            if (maxs[b] > high) high = maxs[b];
        }
        ctx.moveTo(x + 0.5, mid - high * amplitude);
        ctx.lineTo(x + 0.5, mid - low * amplitude);
    }
    ctx.stroke();
}

function drawChannels(ctx, channels, duration, vp, width, laneArea, cut, playedColour, showLabels) {
    const laneHeight = laneArea / channels.length;
    const amplitude = laneHeight / 2 - LANE_PADDING;
    const count = channels[0].mins.length;
    const firstBucket = (vp.start / duration) * count;
    const bucketsPerPixel = ((vp.span / duration) * count) / width;

    channels.forEach((channel, index) => {
        const mid = laneHeight * index + laneHeight / 2;

        ctx.strokeStyle = CENTRE_COLOUR;
        ctx.beginPath();
        ctx.moveTo(0, mid);
        ctx.lineTo(width, mid);
        ctx.stroke();

        strokeColumns(ctx, channel, mid, amplitude, 0, cut, playedColour, firstBucket, bucketsPerPixel);
        strokeColumns(ctx, channel, mid, amplitude, cut, width, UNPLAYED_COLOUR, firstBucket, bucketsPerPixel);

        if (showLabels) {
            ctx.font = '11px monospace';
            ctx.textBaseline = 'top';
            ctx.textAlign = 'left';
            ctx.fillStyle = LABEL_COLOUR;
            const label = channels.length === 2 ? ['L', 'R'][index] : `Ch ${index + 1}`;
            ctx.fillText(label, 6, laneHeight * index + 4);
        }
    });
}

// Places a tile in the viewport by time and frequency, so tiles stay correct while panning and zooming.
function drawTile(ctx, tile, vp, width, height) {
    const x = ((tile.start - vp.start) / vp.span) * width;
    const w = (tile.span / vp.span) * width;
    const yTop = (height * (vp.fHigh - tile.fHigh)) / (vp.fHigh - vp.fLow);
    const yBottom = (height * (vp.fHigh - tile.fLow)) / (vp.fHigh - vp.fLow);
    ctx.drawImage(tile.canvas, x, yTop, w, yBottom - yTop);
}

function drawSpectrogram(ctx, tiles, vp, nyquist, width, height) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    for (const tile of tiles) {
        if (tile) drawTile(ctx, tile, vp, width, height);
    }

    ctx.font = '11px monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const axis = { low: AXIS_LOW_HZ, high: nyquist };
    for (const freq of FREQ_TICKS) {
        if (freq < axis.low || freq > axis.high) continue;
        const fraction = fractionOfFreq(axis, freq);
        if (fraction < vp.fLow || fraction > vp.fHigh) continue;
        const y = (height * (vp.fHigh - fraction)) / (vp.fHigh - vp.fLow);
        const label = frequencyLabel(freq);
        ctx.strokeStyle = CENTRE_COLOUR;
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(width, y + 0.5);
        ctx.stroke();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(4, y - 8, ctx.measureText(label).width + 8, 16);
        ctx.fillStyle = LABEL_COLOUR;
        ctx.fillText(label, 8, y);
    }
}

function drawPlayhead(ctx, x, laneArea) {
    ctx.strokeStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, laneArea);
    ctx.stroke();
}

function drawRuler(ctx, vp, width, laneArea) {
    ctx.strokeStyle = RULER_COLOUR;
    ctx.beginPath();
    ctx.moveTo(0, laneArea + 0.5);
    ctx.lineTo(width, laneArea + 0.5);
    ctx.stroke();

    const step = TICK_STEPS.find((candidate) => vp.span / candidate <= width / TICK_SPACING)
        ?? TICK_STEPS[TICK_STEPS.length - 1];
    const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
    const end = vp.start + vp.span;
    ctx.font = '11px monospace';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = LABEL_COLOUR;
    for (let n = Math.ceil(vp.start / step - 1e-9); n * step <= end + 1e-9; n++) {
        const seconds = n * step;
        const x = ((seconds - vp.start) / vp.span) * width;
        ctx.beginPath();
        ctx.moveTo(x + 0.5, laneArea);
        ctx.lineTo(x + 0.5, laneArea + 5);
        ctx.stroke();
        if (x < width - 40) {
            ctx.fillText(formatTime(seconds, decimals), x + 4, laneArea + RULER_HEIGHT / 2 + 2);
        }
    }
}

function drawFrame(canvas, scene) {
    const { track, view, viewport, tiles, channels, nyquist, width, height, time } = scene;
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = 1;

    const playedColour = getComputedStyle(canvas).getPropertyValue('--highlight-colour').trim() || '#FFF500';
    const laneArea = height - RULER_HEIGHT;
    const playX = ((time - viewport.start) / viewport.span) * width;
    const cut = clamp(Math.round(playX), 0, width);

    if (view === 'spectrogram') {
        drawSpectrogram(ctx, tiles, viewport, nyquist, width, laneArea);
    } else if (channels) {
        drawChannels(ctx, channels, track.duration, viewport, width, laneArea, cut, playedColour, channels.length > 1);
    }

    if (playX >= 0 && playX <= width) drawPlayhead(ctx, playX, laneArea);
    drawRuler(ctx, viewport, width, laneArea);
}

function WaveformTool() {
    const inputRef = useRef(null);
    const audioRef = useRef(null);
    const canvasRef = useRef(null);
    const requestRef = useRef(0);
    const dragRef = useRef(null);
    const wheelRef = useRef(null);
    const jobRef = useRef(0);
    const tileRef = useRef(null);
    const prevTileRef = useRef(null);
    const segRef = useRef(null);

    const [track, setTrack] = useState(null);
    const [viewport, setViewport] = useState(null);
    const [size, setSize] = useState({ width: 0, height: 0 });
    const [view, setView] = useState('spectrogram');
    const [detail, setDetail] = useState(1);
    const [bandPreset, setBandPreset] = useState('full');
    const [customLow, setCustomLow] = useState(DEFAULT_CUSTOM_BAND.low);
    const [customHigh, setCustomHigh] = useState(DEFAULT_CUSTOM_BAND.high);
    const [analysis, setAnalysis] = useState('');
    const [tileVersion, setTileVersion] = useState(0);
    const [peaks, setPeaks] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [dragOver, setDragOver] = useState(false);
    const [playing, setPlaying] = useState(false);
    const [time, setTime] = useState(0);

    const hasTrack = Boolean(track);
    const zoomed = Boolean(track && viewport && isTimeZoomed(viewport, track.duration));
    const freqZoomed = Boolean(viewport && isFreqZoomed(viewport));
    const vpStart = viewport ? viewport.start : 0;
    const vpSpan = viewport ? viewport.span : 0;
    const vpLow = viewport ? viewport.fLow : 0;
    const vpHigh = viewport ? viewport.fHigh : 1;
    const sizeWidth = size.width;
    const sizeHeight = size.height;
    const nyquist = track ? track.buffer.sampleRate / 2 : 0;

    useEffect(() => {
        if (!track) return undefined;
        return () => URL.revokeObjectURL(track.url);
    }, [track]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return undefined;
        const observer = new ResizeObserver(([entry]) => {
            setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
        });
        observer.observe(canvas);
        return () => observer.disconnect();
    }, [hasTrack]);

    // Every viewport change cancels the running job at once; a new job starts after a short idle period.
    useEffect(() => {
        if (!track || view !== 'spectrogram' || !sizeWidth || !sizeHeight) return undefined;
        const token = ++jobRef.current;
        setAnalysis('Analysing…');
        const timer = setTimeout(() => {
            if (jobRef.current !== token) return;
            const dpr = window.devicePixelRatio || 1;
            const cols = clamp(Math.round(sizeWidth * dpr), 64, TILE_MAX_COLUMNS);
            const rowsPx = Math.max(64, sizeHeight - RULER_HEIGHT);
            const plan = planAnalysis(
                { start: vpStart, span: vpSpan, fLow: vpLow, fHigh: vpHigh },
                track.buffer.sampleRate / 2,
                track.buffer.sampleRate,
                rowsPx,
                detail
            );
            const canvas = document.createElement('canvas');
            canvas.width = cols;
            canvas.height = TILE_ROWS;
            const tile = {
                canvas,
                ctx: canvas.getContext('2d'),
                start: vpStart,
                span: vpSpan,
                fLow: vpLow,
                fHigh: vpHigh,
                fLoHz: plan.fLoHz,
                fHiHz: plan.fHiHz,
                cols,
                plan
            };
            prevTileRef.current = tileRef.current;
            tileRef.current = tile;
            setAnalysis('Analysing…');

            let lastUpdate = 0;
            runSliced(
                analysisJob(track.buffer, plan, tile, segRef),
                () => jobRef.current === token,
                () => {
                    const now = performance.now();
                    if (now - lastUpdate > PROGRESS_UPDATE_MS) {
                        lastUpdate = now;
                        setTileVersion((version) => version + 1);
                    }
                },
                () => {
                    setTileVersion((version) => version + 1);
                    setAnalysis(analysisLabel(plan));
                },
                () => setAnalysis('Analysis failed for this region.')
            );
        }, ANALYSIS_DEBOUNCE_MS);
        return () => {
            clearTimeout(timer);
            jobRef.current += 1;
        };
    }, [track, view, vpStart, vpSpan, vpLow, vpHigh, sizeWidth, sizeHeight, detail, nyquist]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!track || !viewport || !size.width || !size.height || !canvas) return;
        drawFrame(canvas, {
            track,
            view,
            viewport,
            tiles: [prevTileRef.current, tileRef.current],
            channels: peaks ? peaks.channels : null,
            nyquist,
            width: size.width,
            height: size.height,
            time
        });
    }, [track, view, viewport, size, time, tileVersion, nyquist, peaks]);

    useEffect(() => {
        if (!playing) return undefined;
        let frame = 0;
        const tick = () => {
            setTime(audioRef.current.currentTime);
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [playing]);

    useEffect(() => {
        if (!playing || !track || !viewport || !zoomed) return;
        if (time < viewport.start || time > viewport.start + viewport.span) {
            setViewport((vp) => ({
                ...vp,
                start: clamp(time - vp.span * FOLLOW_LEAD, 0, track.duration - vp.span)
            }));
        }
    }, [time, playing, track, viewport, zoomed]);

    const loadFile = async (selected) => {
        if (!selected) return;

        const requestId = ++requestRef.current;
        setLoading(true);
        setError('');
        setNotice('');
        let context = null;

        try {
            const format = await readAudioFormat(selected);
            if (requestId !== requestRef.current) return;

            const nativeBytes = format ? format.duration * format.sampleRate * format.channels * 4 : 0;
            const useNative = Boolean(format && format.sampleRate) && nativeBytes <= DECODE_BYTE_LIMIT;
            context = createDecodeContext(useNative ? format.sampleRate : null);

            const buffer = await context.decodeAudioData(await selected.arrayBuffer());
            if (requestId !== requestRef.current) return;
            if (!buffer.length || !buffer.numberOfChannels) {
                throw new Error('No audio');
            }

            if (format && buffer.sampleRate < format.sampleRate) {
                setNotice(
                    `Decoded at ${(buffer.sampleRate / 1000).toFixed(1)} kHz to keep memory use reasonable, ` +
                    `so frequencies above ${(buffer.sampleRate / 2000).toFixed(1)} kHz are not shown.`
                );
            }

            setPlaying(false);
            setTime(0);
            setAnalysis('');
            setPeaks(null);
            tileRef.current = null;
            prevTileRef.current = null;
            segRef.current = null;
            setViewport(fullViewport(buffer.duration));
            setTrack({
                name: selected.name,
                url: URL.createObjectURL(selected),
                size: selected.size,
                isVideo: selected.type.startsWith('video/'),
                duration: buffer.duration,
                buffer
            });
            runSliced(
                peaksJob(buffer),
                () => requestRef.current === requestId,
                () => {},
                (result) => setPeaks(result),
                () => setPeaks(null)
            );
        } catch (err) {
            if (requestId !== requestRef.current) return;
            setTrack(null);
            setError("Couldn't read audio from that file. Your browser may not support its format.");
        } finally {
            context?.close();
            if (requestId === requestRef.current) setLoading(false);
        }
    };

    const openPicker = () => inputRef.current?.click();

    const handleInput = (e) => {
        loadFile(e.target.files[0]);
        e.target.value = '';
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setDragOver(false);
        loadFile(e.dataTransfer.files[0]);
    };

    const seekTo = (seconds) => {
        const audio = audioRef.current;
        if (!audio || !track) return;
        const clamped = clamp(seconds, 0, track.duration);
        audio.currentTime = clamped;
        setTime(clamped);
        setViewport((vp) => (
            isTimeZoomed(vp, track.duration) && (clamped < vp.start || clamped > vp.start + vp.span)
                ? { ...vp, start: clamp(clamped - vp.span / 2, 0, track.duration - vp.span) }
                : vp
        ));
    };

    const togglePlay = () => {
        const audio = audioRef.current;
        if (!audio) return;
        if (audio.paused) {
            audio.play().catch(() => setError("This browser couldn't start playback for that file."));
        } else {
            audio.pause();
        }
    };

    const zoomView = (axis, factor) => {
        if (!track) return;
        setViewport((vp) => (
            axis === 'time'
                ? zoomTime(vp, track.duration, 0.5, factor)
                : zoomFrequency(vp, 0.5, factor)
        ));
    };

    const resetView = () => {
        if (!track) return;
        setViewport(fullViewport(track.duration));
        setBandPreset('full');
    };

    // Zooms the frequency view to a range in Hz. The rest of the spectrum is still analysed when zoomed back out.
    const applyFrequencyRange = (lowHz, highHz) => {
        if (!track) return;
        const axis = { low: AXIS_LOW_HZ, high: nyquist };
        const a = clamp(fractionOfFreq(axis, clamp(lowHz, AXIS_LOW_HZ, nyquist)), 0, 1);
        const b = clamp(fractionOfFreq(axis, clamp(highHz, AXIS_LOW_HZ, nyquist)), 0, 1);
        if (b - a < MIN_FREQ_RANGE) return;
        setViewport((vp) => ({ ...vp, fLow: a, fHigh: b }));
    };

    const choosePreset = (value) => {
        setBandPreset(value);
        if (value === 'full') {
            setViewport((vp) => (vp ? { ...vp, fLow: 0, fHigh: 1 } : vp));
        } else if (value === 'custom') {
            applyFrequencyRange(customLow, customHigh);
        } else {
            applyFrequencyRange(BAND_PRESETS[value].low, BAND_PRESETS[value].high);
        }
    };

    const timeFromPointer = (clientX) => {
        const rect = canvasRef.current.getBoundingClientRect();
        const fraction = clamp((clientX - rect.left) / rect.width, 0, 1);
        return viewport.start + fraction * viewport.span;
    };

    const handleWheel = (e) => {
        if (!track) return;
        const rect = canvasRef.current.getBoundingClientRect();
        const across = clamp((e.clientX - rect.left) / rect.width, 0, 1);
        const specHeight = Math.max(1, rect.height - RULER_HEIGHT);
        const position = clamp(1 - (e.clientY - rect.top) / specHeight, 0, 1);
        const factor = Math.exp(e.deltaY * ZOOM_SENSITIVITY);
        const isHorizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);

        if (isHorizontal) {
            if (!zoomed) return;
            e.preventDefault();
            setViewport((vp) => panTime(vp, track.duration, e.deltaX * vp.span * 0.001));
            return;
        }

        if (e.shiftKey && view === 'spectrogram') {
            if (!freqZoomed && e.deltaY > 0) return;
            e.preventDefault();
            setViewport((vp) => zoomFrequency(vp, position, factor));
            return;
        }

        if (e.shiftKey) {
            if (!zoomed) return;
            e.preventDefault();
            setViewport((vp) => panTime(vp, track.duration, e.deltaY * vp.span * 0.001));
            return;
        }

        // At full view, let the page scroll instead of trapping the wheel.
        if (!zoomed && e.deltaY > 0) return;
        e.preventDefault();
        setViewport((vp) => zoomTime(vp, track.duration, across, factor));
    };

    wheelRef.current = handleWheel;

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return undefined;
        const onWheel = (e) => wheelRef.current?.(e);
        canvas.addEventListener('wheel', onWheel, { passive: false });
        return () => canvas.removeEventListener('wheel', onWheel);
    }, [hasTrack]);

    const handlePointerDown = (e) => {
        const panning = zoomed || (view === 'spectrogram' && freqZoomed);
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = { x: e.clientX, y: e.clientY, base: viewport, panning, moved: false };
        if (!panning) seekTo(timeFromPointer(e.clientX));
    };

    const handlePointerMove = (e) => {
        const drag = dragRef.current;
        if (!drag || !track) return;
        if (!drag.panning) {
            seekTo(timeFromPointer(e.clientX));
            return;
        }

        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        drag.moved = true;

        const rect = e.currentTarget.getBoundingClientRect();
        const specHeight = Math.max(1, rect.height - RULER_HEIGHT);
        let next = drag.base;
        if (zoomed) {
            next = panTime(next, track.duration, (-dx / rect.width) * next.span);
        }
        if (view === 'spectrogram' && freqZoomed) {
            next = panFrequency(next, (dy / specHeight) * (drag.base.fHigh - drag.base.fLow));
        }
        setViewport(next);
    };

    const handlePointerEnd = (e) => {
        const drag = dragRef.current;
        dragRef.current = null;
        if (drag && drag.panning && !drag.moved) {
            seekTo(timeFromPointer(e.clientX));
        }
    };

    const handleCanvasKey = (e) => {
        if (e.key === ' ') {
            e.preventDefault();
            togglePlay();
        } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            seekTo(time - SEEK_STEP);
        } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            seekTo(time + SEEK_STEP);
        } else if (e.key === '+' || e.key === '=') {
            e.preventDefault();
            zoomView('time', 1 / ZOOM_STEP);
        } else if (e.key === '-') {
            e.preventDefault();
            zoomView('time', ZOOM_STEP);
        } else if (e.key === '0') {
            e.preventDefault();
            resetView();
        }
    };

    const hintText = view === 'spectrogram'
        ? 'Wheel: zoom · Shift+wheel: frequency · Drag: pan · Click: seek'
        : 'Wheel: zoom · Drag: pan · Click: seek';

    return (
        <div className="wave-tool" onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
            <input ref={inputRef} type="file" accept="audio/*,video/*" onChange={handleInput} hidden />

            {track ? (
                <div className="wave-filebar">
                    <span className="wave-kind">{track.isVideo ? 'Video' : 'Audio'}</span>
                    <span className="wave-filename" title={track.name}>{track.name}</span>
                    <button type="button" onClick={openPicker}>Change file</button>
                </div>
            ) : (
                <button
                    type="button"
                    className={`wave-dropzone${dragOver ? ' is-dragover' : ''}`}
                    onClick={openPicker}
                    onDragOver={() => setDragOver(true)}
                    onDragLeave={() => setDragOver(false)}
                    disabled={loading}
                >
                    <BsUpload aria-hidden="true" />
                    <span>{loading ? 'Decoding audio...' : 'Drop an audio or video file here, or click to choose'}</span>
                    <small>Decoding happens in your browser, so very long files can take a moment.</small>
                </button>
            )}

            {loading && track && <p className="wave-status" role="status">Decoding audio...</p>}
            {notice && <p className="wave-status">{notice}</p>}
            {error && <p className="wave-error" role="alert">{error}</p>}

            {track && viewport && (
                <>
                    <dl className="wave-stats">
                        <div>
                            <dt>Duration</dt>
                            <dd>{formatTime(track.duration)}</dd>
                        </div>
                        <div>
                            <dt>Sample rate</dt>
                            <dd>{(track.buffer.sampleRate / 1000).toFixed(1)} kHz</dd>
                        </div>
                        <div>
                            <dt>File size</dt>
                            <dd>{sizeLabel(track.size)}</dd>
                        </div>
                        <div>
                            <dt>Channels</dt>
                            <dd>{channelLabel(track.buffer.numberOfChannels)}</dd>
                        </div>
                        <div>
                            <dt>Peak</dt>
                            <dd>{peaks ? peakLabel(peaks.peak) : '…'}</dd>
                        </div>
                    </dl>

                    <div className="wave-toolbar">
                        <div className="wave-zoom-group" role="group" aria-label="Time zoom">
                            <span className="wave-zoom-label">Time</span>
                            <button type="button" aria-label="Zoom out time" onClick={() => zoomView('time', ZOOM_STEP)}>−</button>
                            <button type="button" aria-label="Zoom in time" onClick={() => zoomView('time', 1 / ZOOM_STEP)}>+</button>
                        </div>
                        {view === 'spectrogram' && (
                            <>
                                <div className="wave-zoom-group" role="group" aria-label="Frequency zoom">
                                    <span className="wave-zoom-label">Frequency</span>
                                    <button type="button" aria-label="Zoom out frequency" onClick={() => zoomView('freq', ZOOM_STEP)}>−</button>
                                    <button type="button" aria-label="Zoom in frequency" onClick={() => zoomView('freq', 1 / ZOOM_STEP)}>+</button>
                                </div>
                                <label className="wave-window">
                                    <span className="wave-zoom-label">Zoom to</span>
                                    <select value={bandPreset} onChange={(e) => choosePreset(e.target.value)}>
                                        <option value="full">Full range</option>
                                        {Object.entries(BAND_PRESETS).map(([key, preset]) => (
                                            <option key={key} value={key}>{preset.label}</option>
                                        ))}
                                        <option value="custom">Custom band</option>
                                    </select>
                                </label>
                                {bandPreset === 'custom' && (
                                    <div className="wave-zoom-group wave-band-custom" role="group" aria-label="Custom band in Hz">
                                        <input
                                            type="number"
                                            aria-label="Band start in Hz"
                                            min={0.1}
                                            step="any"
                                            value={customLow}
                                            onChange={(e) => {
                                                const value = Number(e.target.value);
                                                setCustomLow(value);
                                                applyFrequencyRange(value, customHigh);
                                            }}
                                        />
                                        <span className="wave-zoom-label">to</span>
                                        <input
                                            type="number"
                                            aria-label="Band end in Hz"
                                            min={1}
                                            step="any"
                                            value={customHigh}
                                            onChange={(e) => {
                                                const value = Number(e.target.value);
                                                setCustomHigh(value);
                                                applyFrequencyRange(customLow, value);
                                            }}
                                        />
                                        <span className="wave-zoom-label">Hz</span>
                                    </div>
                                )}
                                <label className="wave-window">
                                    <span className="wave-zoom-label">Detail</span>
                                    <select value={detail} onChange={(e) => setDetail(Number(e.target.value))}>
                                        {DETAIL_OPTIONS.map(([label, value]) => (
                                            <option key={label} value={value}>{label}</option>
                                        ))}
                                    </select>
                                </label>
                                <span className="wave-resolution">{analysis}</span>
                            </>
                        )}
                        <button
                            type="button"
                            className="wave-reset"
                            onClick={resetView}
                            disabled={!zoomed && !freqZoomed}
                        >
                            Reset view
                        </button>
                    </div>

                    <div className="wave-canvas-frame">
                        <canvas
                            ref={canvasRef}
                            className="wave-canvas"
                            tabIndex={0}
                            role="slider"
                            aria-label="Playback position. Click or drag to seek."
                            aria-valuemin={0}
                            aria-valuemax={Math.round(track.duration)}
                            aria-valuenow={Math.round(time)}
                            aria-valuetext={formatTime(time)}
                            onPointerDown={handlePointerDown}
                            onPointerMove={handlePointerMove}
                            onPointerUp={handlePointerEnd}
                            onPointerCancel={handlePointerEnd}
                            onKeyDown={handleCanvasKey}
                        />
                    </div>

                    {zoomed && (
                        <label className="wave-scroll">
                            <span className="wave-scroll-label">Scroll</span>
                            <input
                                type="range"
                                min={0}
                                max={track.duration - viewport.span}
                                step="any"
                                value={viewport.start}
                                onChange={(e) => {
                                    const start = Number(e.target.value);
                                    setViewport((vp) => ({ ...vp, start }));
                                }}
                            />
                            <span className="wave-scroll-range">
                                {formatTime(viewport.start)} – {formatTime(viewport.start + viewport.span)}
                            </span>
                        </label>
                    )}

                    <div className="wave-controls">
                        <button
                            type="button"
                            className="wave-play"
                            onClick={togglePlay}
                            aria-label={playing ? 'Pause' : 'Play'}
                        >
                            {playing ? <BsPauseFill aria-hidden="true" /> : <BsPlayFill aria-hidden="true" />}
                        </button>
                        <span className="wave-time">{formatTime(time)} / {formatTime(track.duration)}</span>
                        <div className="wave-views" role="group" aria-label="View">
                            {VIEWS.map(([key, label]) => (
                                <button
                                    key={key}
                                    type="button"
                                    className={view === key ? 'active' : ''}
                                    aria-pressed={view === key}
                                    onClick={() => setView(key)}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        <span className="wave-hint">{hintText}</span>
                    </div>

                    <audio
                        key={track.url}
                        ref={audioRef}
                        src={track.url}
                        preload="metadata"
                        onPlay={() => setPlaying(true)}
                        onPause={(e) => {
                            setPlaying(false);
                            setTime(e.currentTarget.currentTime);
                        }}
                        onEnded={(e) => {
                            setPlaying(false);
                            setTime(e.currentTarget.currentTime);
                        }}
                        onError={() => setError("This browser can't play that file.")}
                    />
                </>
            )}
        </div>
    );
}

export default WaveformTool;
