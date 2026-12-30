import type { MusicMood, SfxCue } from '../types';

/**
 * Lightweight Web Audio synthesizer for background mood beds + transition SFX + TTS mixing.
 * Routes through an optional MediaStreamAudioDestinationNode so canvas.captureStream()
 * exports the real voiceover, music bed, and SFX together inside the downloaded .webm file.
 */
export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;

  private musicTimer: number | null = null;
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private decodedCache = new Map<string, AudioBuffer>();
  private muted = false;
  private musicVolume = 0.18;
  private chordStep = 0;

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.voiceGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      // Punchy Shorts creator vocal chain: clean low-end, warm body, crisp consonant presence, tight leveling
      const voiceHighpass = this.ctx.createBiquadFilter();
      voiceHighpass.type = 'highpass';
      voiceHighpass.frequency.value = 95;

      const voiceWarmth = this.ctx.createBiquadFilter();
      voiceWarmth.type = 'peaking';
      voiceWarmth.frequency.value = 220;
      voiceWarmth.Q.value = 1.0;
      voiceWarmth.gain.value = 1.6;

      const voicePresence = this.ctx.createBiquadFilter();
      voicePresence.type = 'peaking';
      voicePresence.frequency.value = 3400;
      voicePresence.Q.value = 1.1;
      voicePresence.gain.value = 2.8;

      const voiceComp = this.ctx.createDynamicsCompressor();
      voiceComp.threshold.value = -20;
      voiceComp.knee.value = 10;
      voiceComp.ratio.value = 3.5;
      voiceComp.attack.value = 0.005;
      voiceComp.release.value = 0.11;

      this.musicGain.gain.value = this.musicVolume;
      this.voiceGain.gain.value = 1.15;
      this.sfxGain.gain.value = 0.5;
      this.masterGain.gain.value = this.muted ? 0 : 1;

      this.musicGain.connect(this.masterGain);
      this.voiceGain.connect(voiceHighpass);
      voiceHighpass.connect(voiceWarmth);
      voiceWarmth.connect(voicePresence);
      voicePresence.connect(voiceComp);
      voiceComp.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  getRecordingStream(): MediaStream {
    const ctx = this.ensureContext();
    if (!this.recordDest && this.masterGain) {
      this.recordDest = ctx.createMediaStreamDestination();
      this.masterGain.connect(this.recordDest);
    }
    return this.recordDest!.stream;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.04);
    }
  }

  setMusicVolume(vol: number) {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    if (this.musicGain && this.ctx && !this.activeVoiceSource) {
      this.musicGain.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.05);
    }
  }

  private setMusicDucking(ducked: boolean) {
    if (!this.musicGain || !this.ctx) return;
    const target = ducked ? this.musicVolume * 0.34 : this.musicVolume;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  async decodeAudioUrl(dataUrl: string): Promise<AudioBuffer | null> {
    if (!dataUrl) return null;
    const cached = this.decodedCache.get(dataUrl);
    if (cached) return cached;
    try {
      const ctx = this.ensureContext();
      const res = await fetch(dataUrl);
      const arr = await res.arrayBuffer();
      const buffer = await ctx.decodeAudioData(arr);
      this.decodedCache.set(dataUrl, buffer);
      return buffer;
    } catch (err) {
      console.warn('Could not decode audio:', err);
      return null;
    }
  }

  stopVoice() {
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
      } catch {
        // already stopped
      }
      this.activeVoiceSource.disconnect();
      this.activeVoiceSource = null;
    }
    this.setMusicDucking(false);
  }

  async playVoice(dataUrl: string, offsetSec = 0, rate = 1.0, detuneCents = 0) {
    this.stopVoice();
    const buffer = await this.decodeAudioUrl(dataUrl);
    if (!buffer || !this.ctx || !this.voiceGain) return;
    const safeRate = Math.max(0.85, Math.min(1.25, rate || 1.0));
    // Clamp pitch shift out so voices never sound robotic or distorted
    const safeDetune = Math.max(-25, Math.min(25, detuneCents || 0));
    const effectiveSpeed = safeRate * Math.pow(2, safeDetune / 1200);
    const bufferOffset = Math.max(0, offsetSec * effectiveSpeed);
    if (bufferOffset >= buffer.duration - 0.05) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = safeRate;
    source.detune.value = safeDetune;
    source.connect(this.voiceGain);
    this.setMusicDucking(true);
    source.start(0, bufferOffset);
    this.activeVoiceSource = source;
    source.onended = () => {
      if (this.activeVoiceSource === source) {
        this.activeVoiceSource = null;
        this.setMusicDucking(false);
      }
    };
  }

  startMusic(mood: MusicMood) {
    this.stopMusic();
    if (mood === 'none') return;
    const ctx = this.ensureContext();
    if (!this.musicGain) return;

    const progressions: Record<Exclude<MusicMood, 'none'>, { notes: number[][]; intervalMs: number; wave: OscillatorType; cutoff: number }> = {
      suspense: {
        notes: [
          [110, 130.81, 164.81],
          [103.83, 130.81, 155.56],
          [98, 123.47, 146.83],
          [103.83, 130.81, 164.81],
        ],
        intervalMs: 1850,
        wave: 'sawtooth',
        cutoff: 520,
      },
      mystery: {
        notes: [
          [146.83, 174.61, 220],
          [130.81, 164.81, 196],
          [116.54, 146.83, 174.61],
          [130.81, 164.81, 207.65],
        ],
        intervalMs: 2100,
        wave: 'triangle',
        cutoff: 780,
      },
      emotional: {
        notes: [
          [130.81, 196, 246.94],
          [110, 164.81, 220],
          [174.61, 220, 261.63],
          [196, 246.94, 293.66],
        ],
        intervalMs: 2200,
        wave: 'sine',
        cutoff: 900,
      },
      dramatic: {
        notes: [
          [98, 146.83, 196],
          [110, 164.81, 207.65],
          [130.81, 155.56, 196],
          [92.5, 138.59, 185],
        ],
        intervalMs: 1650,
        wave: 'sawtooth',
        cutoff: 440,
      },
      upbeat: {
        notes: [
          [261.63, 329.63, 392],
          [293.66, 369.99, 440],
          [220, 261.63, 329.63],
          [196, 246.94, 293.66],
        ],
        intervalMs: 1200,
        wave: 'triangle',
        cutoff: 1200,
      },
    };

    const config = progressions[mood];
    this.chordStep = 0;

    const triggerChord = () => {
      if (!this.ctx || !this.musicGain) return;
      const now = this.ctx.currentTime;
      const dur = config.intervalMs / 1000;
      const chord = config.notes[this.chordStep % config.notes.length];
      this.chordStep += 1;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(config.cutoff, now);
      filter.connect(this.musicGain);

      chord.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = config.wave;
        osc.frequency.setValueAtTime(freq, now);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(idx === 0 ? 0.14 : 0.08, now + 0.25);
        env.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.96);
        osc.connect(env);
        env.connect(filter);
        osc.start(now);
        osc.stop(now + dur);
      });

      // Subtle low pulse for suspense/dramatic moods
      if (mood === 'suspense' || mood === 'dramatic') {
        const pulse = ctx.createOscillator();
        const pEnv = ctx.createGain();
        pulse.type = 'sine';
        pulse.frequency.setValueAtTime(chord[0] / 2, now);
        pEnv.gain.setValueAtTime(0.001, now);
        pEnv.gain.exponentialRampToValueAtTime(0.18, now + 0.03);
        pEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
        pulse.connect(pEnv);
        pEnv.connect(this.musicGain);
        pulse.start(now);
        pulse.stop(now + 0.6);
      }
    };

    triggerChord();
    this.musicTimer = window.setInterval(triggerChord, config.intervalMs);
  }

  stopMusic() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  playSfx(cue: SfxCue) {
    if (cue === 'none') return;
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;
    const now = ctx.currentTime;

    if (cue === 'boom') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.55);
      gain.gain.setValueAtTime(0.85, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.72);
    } else if (cue === 'chime') {
      [587.33, 880, 1174.66].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.07);
        gain.gain.setValueAtTime(0.001, now + i * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.26, now + i * 0.07 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.65);
        osc.connect(gain);
        gain.connect(this.sfxGain!);
        osc.start(now + i * 0.07);
        osc.stop(now + i * 0.07 + 0.68);
      });
    } else if (cue === 'whoosh') {
      const bufferSize = Math.floor(ctx.sampleRate * 0.35);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(280, now);
      filter.frequency.exponentialRampToValueAtTime(1600, now + 0.25);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
    } else if (cue === 'cash') {
      [987.77, 1318.51].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.08);
        gain.gain.setValueAtTime(0.32, now + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.35);
        osc.connect(gain);
        gain.connect(this.sfxGain!);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.38);
      });
    } else if (cue === 'alarm') {
      [0, 0.16].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(640, now + offset);
        osc.frequency.linearRampToValueAtTime(520, now + offset + 0.12);
        gain.gain.setValueAtTime(0.14, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.13);
        osc.connect(gain);
        gain.connect(this.sfxGain!);
        osc.start(now + offset);
        osc.stop(now + offset + 0.14);
      });
    } else if (cue === 'heartbeat') {
      [0, 0.24].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(idx === 0 ? 78 : 66, now + offset);
        osc.frequency.exponentialRampToValueAtTime(38, now + offset + 0.18);
        gain.gain.setValueAtTime(idx === 0 ? 0.65 : 0.45, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.2);
        osc.connect(gain);
        gain.connect(this.sfxGain!);
        osc.start(now + offset);
        osc.stop(now + offset + 0.22);
      });
    }
  }

  stopBrowserSpeech() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  speakBrowserLine(text: string) {
    if (this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const trimmed = text.trim();
    if (!trimmed) return;
    const utt = new SpeechSynthesisUtterance(trimmed);
    utt.rate = 1.06;
    utt.pitch = 1.0;
    window.speechSynthesis.speak(utt);
  }

  stopAll() {
    this.stopVoice();
    this.stopMusic();
    this.stopBrowserSpeech();
  }
}

export const audioEngine = new StudioAudioEngine();
