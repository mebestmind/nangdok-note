import { useCallback, useEffect, useRef, useState } from 'react';

export type AmbientTrackId = 'rain' | 'cafe' | 'fireplace' | 'forest' | 'library';

export interface AmbientTrackMeta {
  id: AmbientTrackId;
  label: string;
  description: string;
}

export const AMBIENT_TRACKS: AmbientTrackMeta[] = [
  {
    id: 'rain',
    label: '창밖 빗소리',
    description: '처마와 유리창에 잔잔히 내리는 빗방울',
  },
  {
    id: 'cafe',
    label: '아늑한 카페',
    description: '포근한 실내 울림과 잔잔한 찻잔 소리',
  },
  {
    id: 'fireplace',
    label: '타닥타닥 모닥불',
    description: '따뜻한 난로 불길과 장작 타는 소리',
  },
  {
    id: 'forest',
    label: '밤 숲바람',
    description: '소나무 사이로 부는 바람과 먼 풀벌레',
  },
  {
    id: 'library',
    label: '고요한 서재',
    description: '잡음을 덮어주는 부드러운 브라운 노이즈',
  },
];

export interface AmbientPreset {
  id: string;
  label: string;
  volumes: Record<AmbientTrackId, number>;
}

export const AMBIENT_PRESETS: AmbientPreset[] = [
  {
    id: 'rainy_cafe',
    label: '비 오는 날 카페',
    volumes: { rain: 0.58, cafe: 0.42, fireplace: 0, forest: 0, library: 0 },
  },
  {
    id: 'cozy_fireplace',
    label: '모닥불 밤독서',
    volumes: { rain: 0, cafe: 0, fireplace: 0.65, forest: 0.25, library: 0 },
  },
  {
    id: 'rainy_window',
    label: '빗소리 창가',
    volumes: { rain: 0.72, cafe: 0, fireplace: 0, forest: 0, library: 0.22 },
  },
  {
    id: 'midnight_study',
    label: '심야 서재',
    volumes: { rain: 0, cafe: 0, fireplace: 0.3, forest: 0, library: 0.55 },
  },
];

export interface AmbientAudioState {
  isPlaying: boolean;
  masterVolume: number; // 0..1
  duckOnSpeech: boolean;
  volumes: Record<AmbientTrackId, number>;
  activeTrackCount: number;
  activeSummary: string;
  togglePlay: () => void;
  fadeOutAndStop: (durationSec?: number) => void;
  setMasterVolume: (volume: number) => void;
  setDuckOnSpeech: (enabled: boolean) => void;
  setTrackVolume: (id: AmbientTrackId, volume: number) => void;
  applyPreset: (preset: AmbientPreset) => void;
  resetTracks: () => void;
}

const STORAGE_KEY = 'nangdok_ambient_asmr_v1';

interface SavedAmbientPrefs {
  masterVolume: number;
  duckOnSpeech: boolean;
  volumes: Record<AmbientTrackId, number>;
}

const DEFAULT_VOLUMES: Record<AmbientTrackId, number> = {
  rain: 0.58,
  cafe: 0.42,
  fireplace: 0,
  forest: 0,
  library: 0,
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function loadSavedPrefs(): SavedAmbientPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        masterVolume: 0.55,
        duckOnSpeech: true,
        volumes: { ...DEFAULT_VOLUMES },
      };
    }
    const parsed = JSON.parse(raw) as Partial<SavedAmbientPrefs>;
    return {
      masterVolume: clamp01(parsed.masterVolume ?? 0.55),
      duckOnSpeech:
        typeof parsed.duckOnSpeech === 'boolean' ? parsed.duckOnSpeech : true,
      volumes: {
        rain: clamp01(parsed.volumes?.rain ?? DEFAULT_VOLUMES.rain),
        cafe: clamp01(parsed.volumes?.cafe ?? DEFAULT_VOLUMES.cafe),
        fireplace: clamp01(parsed.volumes?.fireplace ?? 0),
        forest: clamp01(parsed.volumes?.forest ?? 0),
        library: clamp01(parsed.volumes?.library ?? 0),
      },
    };
  } catch {
    return {
      masterVolume: 0.55,
      duckOnSpeech: true,
      volumes: { ...DEFAULT_VOLUMES },
    };
  }
}

function createNoiseBuffer(
  ctx: AudioContext,
  type: 'white' | 'pink' | 'brown',
  durationSec = 6,
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * durationSec;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    if (type === 'white') {
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } else if (type === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
    } else {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.2;
      }
    }

    // Gentle crossfade at loop edges to eliminate any click on loop boundary
    const fadeSamples = Math.min(2048, Math.floor(length / 10));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIdx = length - fadeSamples + i;
      const mixed = data[i] * t + data[tailIdx] * (1 - t);
      data[i] = mixed;
    }
  }

  return buffer;
}

interface SynthNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  trackGains: Record<AmbientTrackId, GainNode>;
  cleanupFns: Array<() => void>;
}

function buildSoundscapeGraph(
  ctx: AudioContext,
  initialVolumes: Record<AmbientTrackId, number>,
): SynthNodes {
  const cleanupFns: Array<() => void> = [];
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
  masterGain.connect(ctx.destination);

  const whiteBuf = createNoiseBuffer(ctx, 'white', 4);
  const pinkBuf = createNoiseBuffer(ctx, 'pink', 6);
  const brownBuf = createNoiseBuffer(ctx, 'brown', 6);

  const makeLoop = (buf: AudioBuffer) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start();
    cleanupFns.push(() => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped
      }
    });
    return src;
  };

  const trackGains = {} as Record<AmbientTrackId, GainNode>;
  const makeTrackGain = (id: AmbientTrackId) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(initialVolumes[id], ctx.currentTime);
    g.connect(masterGain);
    trackGains[id] = g;
    return g;
  };

  // 1. RAIN: Layered warm steady rainfall + gentle windowpane droplet patters
  {
    const rainGain = makeTrackGain('rain');

    const rainBase = makeLoop(pinkBuf);
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(1150, ctx.currentTime);
    lowpass.Q.setValueAtTime(0.6, ctx.currentTime);

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.setValueAtTime(220, ctx.currentTime);

    // Slow natural rain intensity swell LFO
    const swellLfo = ctx.createOscillator();
    swellLfo.type = 'sine';
    swellLfo.frequency.setValueAtTime(0.09, ctx.currentTime);
    const swellDepth = ctx.createGain();
    swellDepth.gain.setValueAtTime(280, ctx.currentTime);
    swellLfo.connect(swellDepth);
    swellDepth.connect(lowpass.frequency);
    swellLfo.start();
    cleanupFns.push(() => {
      try {
        swellLfo.stop();
      } catch {
        // Ignore
      }
    });

    const baseLevel = ctx.createGain();
    baseLevel.gain.setValueAtTime(0.55, ctx.currentTime);

    rainBase.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(baseLevel);
    baseLevel.connect(rainGain);

    // Soft window droplets
    const dropletTimer = window.setInterval(() => {
      if (ctx.state !== 'running' || rainGain.gain.value < 0.02) return;
      if (Math.random() > 0.65) return;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = whiteBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1900 + Math.random() * 1800, now);
      bp.Q.setValueAtTime(4.5, now);

      const env = ctx.createGain();
      const peak = 0.04 + Math.random() * 0.05;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(peak, now + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

      src.connect(bp);
      bp.connect(env);
      env.connect(rainGain);
      src.start(now, Math.random() * 2, 0.06);
    }, 160);
    cleanupFns.push(() => window.clearInterval(dropletTimer));
  }

  // 2. CAFE: Warm muffled room ambience + subtle breathing murmur + delicate porcelain clinks
  {
    const cafeGain = makeTrackGain('cafe');

    const murmurA = makeLoop(brownBuf);
    const murmurFilterA = ctx.createBiquadFilter();
    murmurFilterA.type = 'bandpass';
    murmurFilterA.frequency.setValueAtTime(340, ctx.currentTime);
    murmurFilterA.Q.setValueAtTime(0.8, ctx.currentTime);

    const murmurB = makeLoop(pinkBuf);
    const murmurFilterB = ctx.createBiquadFilter();
    murmurFilterB.type = 'bandpass';
    murmurFilterB.frequency.setValueAtTime(620, ctx.currentTime);
    murmurFilterB.Q.setValueAtTime(1.1, ctx.currentTime);

    const chatterMod = ctx.createOscillator();
    chatterMod.type = 'sine';
    chatterMod.frequency.setValueAtTime(0.22, ctx.currentTime);
    const chatterDepth = ctx.createGain();
    chatterDepth.gain.setValueAtTime(0.08, ctx.currentTime);

    const murmurGainB = ctx.createGain();
    murmurGainB.gain.setValueAtTime(0.26, ctx.currentTime);
    chatterMod.connect(chatterDepth);
    chatterDepth.connect(murmurGainB.gain);
    chatterMod.start();
    cleanupFns.push(() => {
      try {
        chatterMod.stop();
      } catch {
        // Ignore
      }
    });

    const murmurGainA = ctx.createGain();
    murmurGainA.gain.setValueAtTime(0.45, ctx.currentTime);

    murmurA.connect(murmurFilterA);
    murmurFilterA.connect(murmurGainA);
    murmurGainA.connect(cafeGain);

    murmurB.connect(murmurFilterB);
    murmurFilterB.connect(murmurGainB);
    murmurGainB.connect(cafeGain);

    // Subtle occasional ceramic cup clink & soft steam hiss
    const cafeEventTimer = window.setInterval(() => {
      if (ctx.state !== 'running' || cafeGain.gain.value < 0.02) return;
      const roll = Math.random();
      const now = ctx.currentTime;

      if (roll < 0.22) {
        // Gentle ceramic cup clink
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const baseFreq = 2150 + Math.random() * 650;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq, now);
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(baseFreq * 1.52, now);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(0.022, now + 0.005);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

        osc.connect(env);
        overtone.connect(env);
        env.connect(cafeGain);
        osc.start(now);
        overtone.start(now);
        osc.stop(now + 0.18);
        overtone.stop(now + 0.18);
      } else if (roll > 0.9) {
        // Distant soft espresso steam whisper
        const src = ctx.createBufferSource();
        src.buffer = pinkBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1600, now);
        bp.Q.setValueAtTime(1.4, now);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.045, now + 0.35);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);

        src.connect(bp);
        bp.connect(env);
        env.connect(cafeGain);
        src.start(now, Math.random() * 2, 1.3);
      }
    }, 1800);
    cleanupFns.push(() => window.clearInterval(cafeEventTimer));
  }

  // 3. FIREPLACE: Deep warm hearth rumble + organic wood crackle pops
  {
    const fireGain = makeTrackGain('fireplace');

    const hearth = makeLoop(brownBuf);
    const hearthFilter = ctx.createBiquadFilter();
    hearthFilter.type = 'lowpass';
    hearthFilter.frequency.setValueAtTime(155, ctx.currentTime);

    const flameLfo = ctx.createOscillator();
    flameLfo.type = 'sine';
    flameLfo.frequency.setValueAtTime(0.35, ctx.currentTime);
    const flameDepth = ctx.createGain();
    flameDepth.gain.setValueAtTime(0.14, ctx.currentTime);

    const hearthLevel = ctx.createGain();
    hearthLevel.gain.setValueAtTime(0.65, ctx.currentTime);
    flameLfo.connect(flameDepth);
    flameDepth.connect(hearthLevel.gain);
    flameLfo.start();
    cleanupFns.push(() => {
      try {
        flameLfo.stop();
      } catch {
        // Ignore
      }
    });

    hearth.connect(hearthFilter);
    hearthFilter.connect(hearthLevel);
    hearthLevel.connect(fireGain);

    // Warm wood crackles & ember pops
    const crackleTimer = window.setInterval(() => {
      if (ctx.state !== 'running' || fireGain.gain.value < 0.02) return;
      if (Math.random() > 0.52) return;
      const now = ctx.currentTime;
      const bursts = Math.random() > 0.72 ? 2 : 1;

      for (let b = 0; b < bursts; b++) {
        const offset = b * (0.025 + Math.random() * 0.05);
        const src = ctx.createBufferSource();
        src.buffer = whiteBuf;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(950 + Math.random() * 2600, now + offset);
        bp.Q.setValueAtTime(2.6, now + offset);

        const env = ctx.createGain();
        const peak = 0.08 + Math.random() * 0.14;
        env.gain.setValueAtTime(0.0001, now + offset);
        env.gain.exponentialRampToValueAtTime(peak, now + offset + 0.003);
        env.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.022 + Math.random() * 0.015);

        src.connect(bp);
        bp.connect(env);
        env.connect(fireGain);
        src.start(now + offset, Math.random() * 2, 0.05);
      }
    }, 190);
    cleanupFns.push(() => window.clearInterval(crackleTimer));
  }

  // 4. NIGHT FOREST: Gentle pine breeze + soft distant night crickets
  {
    const forestGain = makeTrackGain('forest');

    const wind = makeLoop(pinkBuf);
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(420, ctx.currentTime);
    windFilter.Q.setValueAtTime(1.6, ctx.currentTime);

    const windLfo = ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.setValueAtTime(0.11, ctx.currentTime);
    const windDepth = ctx.createGain();
    windDepth.gain.setValueAtTime(190, ctx.currentTime);
    windLfo.connect(windDepth);
    windDepth.connect(windFilter.frequency);
    windLfo.start();
    cleanupFns.push(() => {
      try {
        windLfo.stop();
      } catch {
        // Ignore
      }
    });

    const windLevel = ctx.createGain();
    windLevel.gain.setValueAtTime(0.42, ctx.currentTime);
    wind.connect(windFilter);
    windFilter.connect(windLevel);
    windLevel.connect(forestGain);

    // Soft rhythmic night crickets
    const cricketTimer = window.setInterval(() => {
      if (ctx.state !== 'running' || forestGain.gain.value < 0.02) return;
      if (Math.random() > 0.58) return;
      const now = ctx.currentTime;
      const pulses = 3 + Math.floor(Math.random() * 2);

      for (let p = 0; p < pulses; p++) {
        const start = now + p * 0.068;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(4050 + Math.random() * 140, start);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(0.012, start + 0.015);
        env.gain.exponentialRampToValueAtTime(0.0001, start + 0.055);

        osc.connect(env);
        env.connect(forestGain);
        osc.start(start);
        osc.stop(start + 0.06);
      }
    }, 1150);
    cleanupFns.push(() => window.clearInterval(cricketTimer));
  }

  // 5. QUIET LIBRARY: Velvet warm brown noise that keeps speech frequencies open
  {
    const libraryGain = makeTrackGain('library');
    const velvet = makeLoop(brownBuf);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, ctx.currentTime);
    lp.Q.setValueAtTime(0.5, ctx.currentTime);

    const level = ctx.createGain();
    level.gain.setValueAtTime(0.52, ctx.currentTime);

    velvet.connect(lp);
    lp.connect(level);
    level.connect(libraryGain);
  }

  return { ctx, masterGain, trackGains, cleanupFns };
}

export function useAmbientAudio(isSpeechPlaying: boolean): AmbientAudioState {
  const initial = loadSavedPrefs();
  const [isPlaying, setIsPlaying] = useState(false);
  const [masterVolume, setMasterVolumeState] = useState(initial.masterVolume);
  const [duckOnSpeech, setDuckOnSpeechState] = useState(initial.duckOnSpeech);
  const [volumes, setVolumes] = useState<Record<AmbientTrackId, number>>(
    initial.volumes,
  );

  const nodesRef = useRef<SynthNodes | null>(null);
  const fadeStopTimerRef = useRef<number | null>(null);

  // Persist user's ASMR mixer settings locally
  useEffect(() => {
    try {
      const payload: SavedAmbientPrefs = {
        masterVolume,
        duckOnSpeech,
        volumes,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [masterVolume, duckOnSpeech, volumes]);

  const computeEffectiveMaster = useCallback(
    (vol: number, duck: boolean, speaking: boolean) => {
      const duckFactor = duck && speaking ? 0.55 : 1.0;
      return Math.max(0.0001, vol * duckFactor * 0.72);
    },
    [],
  );

  const ensureEngineStarted = useCallback(
    async (overrideVolumes?: Record<AmbientTrackId, number>) => {
      if (fadeStopTimerRef.current) {
        window.clearTimeout(fadeStopTimerRef.current);
        fadeStopTimerRef.current = null;
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      if (!nodesRef.current) {
        const ctx = new AudioCtx();
        nodesRef.current = buildSoundscapeGraph(ctx, overrideVolumes ?? volumes);
      }

      const nodes = nodesRef.current;
      if (nodes.ctx.state === 'suspended') {
        await nodes.ctx.resume();
      }

      const now = nodes.ctx.currentTime;
      const target = computeEffectiveMaster(
        masterVolume,
        duckOnSpeech,
        isSpeechPlaying,
      );
      nodes.masterGain.gain.cancelScheduledValues(now);
      nodes.masterGain.gain.setValueAtTime(
        Math.max(0.0001, nodes.masterGain.gain.value),
        now,
      );
      nodes.masterGain.gain.linearRampToValueAtTime(target, now + 0.35);
      setIsPlaying(true);
    },
    [computeEffectiveMaster, duckOnSpeech, isSpeechPlaying, masterVolume, volumes],
  );

  const fadeOutAndStop = useCallback((durationSec = 0.35) => {
    const nodes = nodesRef.current;
    if (!nodes) {
      setIsPlaying(false);
      return;
    }
    const now = nodes.ctx.currentTime;
    nodes.masterGain.gain.cancelScheduledValues(now);
    nodes.masterGain.gain.setValueAtTime(
      Math.max(0.0001, nodes.masterGain.gain.value),
      now,
    );
    nodes.masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
    setIsPlaying(false);

    if (fadeStopTimerRef.current) {
      window.clearTimeout(fadeStopTimerRef.current);
    }
    fadeStopTimerRef.current = window.setTimeout(() => {
      if (nodesRef.current && nodesRef.current.ctx.state === 'running') {
        void nodesRef.current.ctx.suspend();
      }
    }, Math.ceil(durationSec * 1000) + 60);
  }, []);

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      fadeOutAndStop(0.3);
    } else {
      const hasAnyTrack = Object.values(volumes).some((v) => v > 0.01);
      if (!hasAnyTrack) {
        const next = { ...DEFAULT_VOLUMES };
        setVolumes(next);
        void ensureEngineStarted(next);
      } else {
        void ensureEngineStarted();
      }
    }
  }, [ensureEngineStarted, fadeOutAndStop, isPlaying, volumes]);

  // Smoothly update master volume & voice ducking while playing
  useEffect(() => {
    const nodes = nodesRef.current;
    if (!nodes || !isPlaying) return;
    const now = nodes.ctx.currentTime;
    const target = computeEffectiveMaster(
      masterVolume,
      duckOnSpeech,
      isSpeechPlaying,
    );
    nodes.masterGain.gain.cancelScheduledValues(now);
    nodes.masterGain.gain.setTargetAtTime(target, now, 0.14);
  }, [masterVolume, duckOnSpeech, isSpeechPlaying, isPlaying, computeEffectiveMaster]);

  // Smoothly update individual track volumes
  useEffect(() => {
    const nodes = nodesRef.current;
    if (!nodes) return;
    const now = nodes.ctx.currentTime;
    (Object.keys(volumes) as AmbientTrackId[]).forEach((id) => {
      const g = nodes.trackGains[id];
      if (g) {
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(volumes[id], now, 0.08);
      }
    });
  }, [volumes]);

  const setMasterVolume = useCallback((v: number) => {
    setMasterVolumeState(clamp01(v));
  }, []);

  const setDuckOnSpeech = useCallback((enabled: boolean) => {
    setDuckOnSpeechState(enabled);
  }, []);

  const setTrackVolume = useCallback(
    (id: AmbientTrackId, volume: number) => {
      const clamped = clamp01(volume);
      setVolumes((prev) => {
        const next = { ...prev, [id]: clamped };
        if (!isPlaying && clamped > 0.01) {
          void ensureEngineStarted(next);
        }
        return next;
      });
    },
    [ensureEngineStarted, isPlaying],
  );

  const applyPreset = useCallback(
    (preset: AmbientPreset) => {
      const next = { ...preset.volumes };
      setVolumes(next);
      void ensureEngineStarted(next);
    },
    [ensureEngineStarted],
  );

  const resetTracks = useCallback(() => {
    setVolumes({
      rain: 0,
      cafe: 0,
      fireplace: 0,
      forest: 0,
      library: 0,
    });
    fadeOutAndStop(0.25);
  }, [fadeOutAndStop]);

  // Teardown AudioContext cleanly on unmount
  useEffect(() => {
    return () => {
      if (fadeStopTimerRef.current) {
        window.clearTimeout(fadeStopTimerRef.current);
      }
      const nodes = nodesRef.current;
      if (nodes) {
        nodes.cleanupFns.forEach((fn) => fn());
        void nodes.ctx.close();
        nodesRef.current = null;
      }
    };
  }, []);

  const activeNames = AMBIENT_TRACKS.filter((t) => volumes[t.id] > 0.01).map(
    (t) => t.label,
  );

  const activeSummary =
    activeNames.length === 0
      ? '배경음'
      : activeNames.length === 1
        ? activeNames[0]
        : `${activeNames[0]} 외 ${activeNames.length - 1}`;

  return {
    isPlaying,
    masterVolume,
    duckOnSpeech,
    volumes,
    activeTrackCount: activeNames.length,
    activeSummary,
    togglePlay,
    fadeOutAndStop,
    setMasterVolume,
    setDuckOnSpeech,
    setTrackVolume,
    applyPreset,
    resetTracks,
  };
}
