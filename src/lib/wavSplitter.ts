/**
 * Splits a single decoded full-episode AudioBuffer into individual scene WAV data URLs.
 * Searches for natural quiet pauses near each estimated boundary so words are never clipped.
 */
export interface SlicedSceneAudio {
  dataUrl: string;
  durationSec: number;
}

function encodeAudioBufferSliceToWav(
  channelData: Float32Array,
  sampleRate: number,
  startSample: number,
  endSample: number
): string {
  const length = Math.max(1, endSample - startSample);
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // Standard 44-byte RIFF/WAVE header (16-bit mono PCM)
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, length * 2, true);

  let offset = 44;
  for (let i = startSample; i < endSample; i += 1) {
    const s = Math.max(-1, Math.min(1, channelData[i] || 0));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  // Convert ArrayBuffer to base64 in chunks to avoid call-stack limits
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function textSpeakWeight(text: string): number {
  const clean = text.trim();
  if (!clean) return 1;
  // Approximate spoken length accounting for sentence pauses
  const pauseMatches = clean.match(/[.!?,;—-]+/g);
  const pauseWeight = (pauseMatches ? pauseMatches.length : 0) * 8;
  return Math.max(8, clean.length + pauseWeight);
}

function findQuietestSample(
  data: Float32Array,
  sampleRate: number,
  targetSample: number,
  minSample: number,
  maxSample: number
): number {
  const searchRadius = Math.floor(sampleRate * 0.9);
  const lo = Math.max(minSample, targetSample - searchRadius);
  const hi = Math.min(maxSample, targetSample + searchRadius);
  const windowSize = Math.max(256, Math.floor(sampleRate * 0.06));
  const step = Math.max(128, Math.floor(sampleRate * 0.02));

  let bestIdx = Math.max(minSample, Math.min(maxSample, targetSample));
  let bestEnergy = Number.POSITIVE_INFINITY;

  for (let i = lo; i <= hi - windowSize; i += step) {
    let sumSq = 0;
    for (let j = 0; j < windowSize; j += 4) {
      const v = data[i + j];
      sumSq += v * v;
    }
    // Slight preference for staying close to expected boundary
    const distPenalty = Math.abs(i + windowSize / 2 - targetSample) / Math.max(1, searchRadius) * 0.0002;
    const score = sumSq / (windowSize / 4) + distPenalty;
    if (score < bestEnergy) {
      bestEnergy = score;
      bestIdx = i + Math.floor(windowSize / 2);
    }
  }
  return bestIdx;
}

export function splitEpisodeAudioBuffer(
  audioBuffer: AudioBuffer,
  sceneTexts: string[]
): SlicedSceneAudio[] {
  const sampleRate = audioBuffer.sampleRate;
  const totalSamples = audioBuffer.length;
  const data = audioBuffer.getChannelData(0);

  if (sceneTexts.length <= 1) {
    return [
      {
        dataUrl: encodeAudioBufferSliceToWav(data, sampleRate, 0, totalSamples),
        durationSec: totalSamples / sampleRate,
      },
    ];
  }

  const weights = sceneTexts.map(textSpeakWeight);
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  const boundaries: number[] = [0];
  let acc = 0;
  for (let i = 0; i < sceneTexts.length - 1; i += 1) {
    acc += weights[i];
    const target = Math.floor((acc / totalWeight) * totalSamples);
    const minS = boundaries[boundaries.length - 1] + Math.floor(sampleRate * 0.6);
    const maxS = totalSamples - Math.floor(sampleRate * 0.6 * (sceneTexts.length - 1 - i));
    const split =
      maxS > minS
        ? findQuietestSample(data, sampleRate, target, minS, maxS)
        : Math.min(totalSamples - 1, Math.max(boundaries[boundaries.length - 1] + 1, target));
    boundaries.push(split);
  }
  boundaries.push(totalSamples);

  return sceneTexts.map((_, idx) => {
    const start = boundaries[idx];
    const end = boundaries[idx + 1];
    return {
      dataUrl: encodeAudioBufferSliceToWav(data, sampleRate, start, end),
      durationSec: Math.max(0.5, (end - start) / sampleRate),
    };
  });
}
