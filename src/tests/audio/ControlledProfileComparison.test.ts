import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ControlledProfileComparisonRunner,
  formatControlledProfileComparisonSummary,
  type ControlledProfileComparisonReport,
} from '../../audio/ControlledProfileComparison';
import type { HardwareValidationController } from '../../audio/HardwareStabilityValidator';
import { SharedMediaStreamManager } from '../../audio/SharedMediaStreamManager';
import {
  LoopbackCaptureProcessorCore,
  LoopbackGeneratorProcessorCore,
  type LoopbackCaptureInboundMessage,
  type LoopbackCaptureOutboundMessage,
  type LoopbackGeneratorInboundMessage,
  type LoopbackGeneratorOutboundMessage,
} from '../../audio/loopbackProbeCore';
import {
  AudioEngine,
  type ConnectionDiagnosticsSnapshot,
  type MediaDevicesLike,
} from '../../engine/AudioEngine';
import {
  resolvePerformanceProfile,
  type PerformanceProfileId,
} from '../../engine/PerformanceProfile';

function createMockAudioStream(opts: {
  streamId: string;
  deviceId: string;
  label?: string;
  channelCount?: number;
  sampleRate?: number;
  echoCancellation?: boolean;
}) {
  let readyState: MediaStreamTrackState = 'live';
  const endedListeners = new Set<() => void>();
  const stopSpy = vi.fn(() => {
    readyState = 'ended';
    for (const fn of Array.from(endedListeners)) fn();
  });

  const track = {
    id: `${opts.streamId}-trk`,
    kind: 'audio',
    label: opts.label ?? 'PreSonus AudioBox GO',
    get readyState() {
      return readyState;
    },
    stop: stopSpy,
    getSettings: () => ({
      deviceId: opts.deviceId,
      channelCount: opts.channelCount ?? 2,
      sampleRate: opts.sampleRate ?? 48000,
      echoCancellation: opts.echoCancellation ?? false,
      latency: 0.01,
    }),
    getCapabilities: () => ({
      channelCount: { min: 1, max: opts.channelCount ?? 2 },
    }),
    addEventListener: vi.fn((ev: string, fn: () => void) => {
      if (ev === 'ended') endedListeners.add(fn);
    }),
    removeEventListener: vi.fn((ev: string, fn: () => void) => {
      if (ev === 'ended') endedListeners.delete(fn);
    }),
  } as unknown as MediaStreamTrack;

  const stream = {
    id: opts.streamId,
    getAudioTracks: () => [track],
    getTracks: () => [track],
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as MediaStream;

  return {
    stream,
    track,
    stopSpy,
    forceEndTrack: () => {
      readyState = 'ended';
      for (const fn of Array.from(endedListeners)) fn();
    },
  };
}

function createProfileAwareLoopbackSimulation(args: {
  sampleRate?: number;
  latencyMsForHint: (
    hint: AudioContextLatencyCategory | undefined,
    contextCreateIndex: number
  ) => number;
  overrideConstructorHint?: (
    requested: AudioContextLatencyCategory | undefined
  ) => AudioContextLatencyCategory | undefined;
  dropOptionsInConstructorOnLowLatency?: boolean;
  loopbackGain?: number;
  noiseAmplitude?: number;
}) {
  const sr = args.sampleRate ?? 48000;
  const loopbackGain = args.loopbackGain ?? 1.15;
  const noiseAmp = args.noiseAmplitude ?? 0;
  let contextCreateIndex = 0;
  let activeLatencySamples = Math.round((args.latencyMsForHint('balanced', 1) / 1000) * sr);
  const maxDelaySamples = sr * 2;
  const delayLine = new Float32Array(maxDelaySamples);
  let writeIdx = 0;
  let pumpTimer: ReturnType<typeof setInterval> | null = null;
  let pumpFrame = 48000;

  let activeGenerator: { core: LoopbackGeneratorProcessorCore; ctx: AudioContext } | null = null;
  let activeCapture: { core: LoopbackCaptureProcessorCore; ctx: AudioContext } | null = null;
  const createdContexts: Array<{
    index: number;
    hintPassed: AudioContextLatencyCategory | undefined;
    ctx: AudioContext;
    closeSpy: ReturnType<typeof vi.fn>;
  }> = [];

  const ensurePump = () => {
    if (pumpTimer) return;
    pumpTimer = setInterval(() => {
      if (!activeGenerator && !activeCapture) return;
      const block = 128;
      const genOutL = new Float32Array(block);
      const genOutR = new Float32Array(block);
      const capInL = new Float32Array(block);
      const capInR = new Float32Array(block);
      const capOutL = new Float32Array(block);
      const capOutR = new Float32Array(block);

      const nowSec = pumpFrame / sr;
      if (activeGenerator) {
        activeGenerator.core.process([genOutL, genOutR], block, nowSec, pumpFrame);
      }

      for (let i = 0; i < block; i++) {
        const delayedReadIdx =
          (writeIdx - activeLatencySamples + maxDelaySamples) % maxDelaySamples;
        const nVal =
          noiseAmp > 0
            ? noiseAmp * Math.sin((pumpFrame + i) * 0.27) * 0.7 +
              noiseAmp * Math.cos((pumpFrame + i) * 0.61) * 0.3
            : 0;
        capInL[i] = Math.max(-1, Math.min(1, delayLine[delayedReadIdx] + nVal));
        capInR[i] = capInL[i];
        delayLine[writeIdx] = Math.max(-1, Math.min(1, genOutL[i] * loopbackGain));
        writeIdx = (writeIdx + 1) % maxDelaySamples;
      }

      if (activeCapture) {
        activeCapture.core.process([capInL, capInR], [capOutL, capOutR], block, nowSec, pumpFrame);
      }
      pumpFrame += block;
    }, 1);
  };

  const stopPump = () => {
    if (pumpTimer) {
      clearInterval(pumpTimer);
      pumpTimer = null;
    }
    activeGenerator = null;
    activeCapture = null;
  };

  const createAudioContext = (opts?: AudioContextOptions): AudioContext => {
    contextCreateIndex += 1;
    if (args.dropOptionsInConstructorOnLowLatency && opts?.latencyHint === 'interactive') {
      throw new TypeError('Simulated rejection when interactive hint is passed');
    }
    const rawHint =
      typeof opts?.latencyHint === 'string'
        ? (opts.latencyHint as AudioContextLatencyCategory)
        : undefined;
    const effectiveHint = args.overrideConstructorHint
      ? args.overrideConstructorHint(rawHint)
      : rawHint;

    const latencyMs = args.latencyMsForHint(effectiveHint, contextCreateIndex);
    activeLatencySamples = Math.max(128, Math.round((latencyMs / 1000) * sr));
    delayLine.fill(0);

    let state: AudioContextState = 'running';
    const closeSpy = vi.fn(async () => {
      state = 'closed';
    });

    const ctx = {
      sampleRate: opts?.sampleRate ?? sr,
      get state() {
        return state;
      },
      get currentTime() {
        return pumpFrame / sr;
      },
      baseLatency: effectiveHint === 'interactive' ? 0.004 : 0.01,
      outputLatency: effectiveHint === 'interactive' ? 0.012 : 0.04,
      destination: { connect: vi.fn(), disconnect: vi.fn() },
      audioWorklet: { addModule: vi.fn(async () => undefined) },
      resume: vi.fn(async () => {
        state = 'running';
      }),
      close: closeSpy,
      setSinkId: vi.fn(async () => {}),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      createChannelMerger: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
      createChannelSplitter: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
      createMediaStreamSource: vi.fn(() => ({
        channelCount: 2,
        channelCountMode: 'max',
        channelInterpretation: 'discrete',
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createGain: vi.fn(() => ({
        gain: { value: 1 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createAnalyser: vi.fn(() => ({
        fftSize: 256,
        smoothingTimeConstant: 0,
        connect: vi.fn(),
        disconnect: vi.fn(),
        getFloatTimeDomainData: (arr: Float32Array) => arr.fill(0),
      })),
    } as unknown as AudioContext;

    createdContexts.push({
      index: contextCreateIndex,
      hintPassed: rawHint,
      ctx,
      closeSpy,
    });
    return ctx;
  };

  const createWorkletNode = (ctx: AudioContext, name: string): AudioWorkletNode => {
    const port: {
      onmessage: ((ev: MessageEvent<unknown>) => void) | null;
      postMessage: (msg: unknown) => void;
    } = {
      onmessage: null,
      postMessage: () => {},
    };

    if (name === 'case-loopback-generator-processor') {
      const core = new LoopbackGeneratorProcessorCore(sr, (msg: LoopbackGeneratorOutboundMessage) => {
        port.onmessage?.({ data: msg } as MessageEvent<unknown>);
      });
      activeGenerator = { core, ctx };
      ensurePump();
      port.postMessage = (msg) => core.handleMessage(msg as LoopbackGeneratorInboundMessage);
      return {
        port,
        connect: vi.fn(),
        disconnect: vi.fn(() => {
          if (activeGenerator?.core === core) activeGenerator = null;
        }),
      } as unknown as AudioWorkletNode;
    }

    if (name === 'case-loopback-capture-processor') {
      const core = new LoopbackCaptureProcessorCore(sr, (msg: LoopbackCaptureOutboundMessage) => {
        port.onmessage?.({ data: msg } as MessageEvent<unknown>);
      });
      activeCapture = { core, ctx };
      ensurePump();
      port.postMessage = (msg) => core.handleMessage(msg as LoopbackCaptureInboundMessage);
      return {
        port,
        connect: vi.fn(),
        disconnect: vi.fn(() => {
          if (activeCapture?.core === core) activeCapture = null;
        }),
      } as unknown as AudioWorkletNode;
    }

    // AudioEngine main TapeCore worklet node
    return {
      port: { onmessage: null, postMessage: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
      onprocessorerror: null,
    } as unknown as AudioWorkletNode;
  };

  return {
    createdContexts,
    createAudioContext,
    createWorkletNode,
    stopPump,
  };
}

function buildControllerFromEngine(engine: AudioEngine): HardwareValidationController {
  return {
    getDiagnostics: () => engine.getConnectionDiagnostics(),
    getMainAudioContext: () => engine.ensureAudioContext(),
    checkSafety: () => engine.checkPhysicalLoopbackSafety(),
    getControlledReinitStatus: () => engine.getControlledReinitStatus(),
    setPerformanceProfile: (profile) => engine.setPerformanceProfile(profile),
    getPerformanceProfile: () => engine.getPerformanceProfile(),
    reconstructAudioContextControlled: (opts) => engine.reconstructAudioContextControlled(opts),
    getSharedMediaStreamManager: () => engine.getSharedMediaStreamManager(),
    inspectSharedStreamCompatibility: (params) =>
      engine.getSharedMediaStreamManager().inspectCompatibility({
        ...params,
        ownerRoleFilter: 'audio-engine',
      }),
    acquireSharedInputStream: (params) => engine.acquireSharedStreamForConsumer(params),
    getEngineOpenStreamIds: () => engine.getOpenEngineStreamIds(),
    getReconstructCount: () => engine.getAudioContextRebuildCount(),
  };
}

describe('Intervención 08 — Prueba G: Comparación física controlada BALANCED vs LOW LATENCY', () => {
  const enginesToDispose: AudioEngine[] = [];
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (enginesToDispose.length > 0) {
      enginesToDispose.pop()?.dispose();
    }
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  it('detecta mejora física reproducible de LOW LATENCY preservando el mismo MediaStream compartido y 0 llamadas extra a getUserMedia', async () => {
    const sim = createProfileAwareLoopbackSimulation({
      sampleRate: 48000,
      latencyMsForHint: (hint) => (hint === 'interactive' ? 21.5 : 58.25),
    });
    cleanups.push(sim.stopPump);

    const engineStream = createMockAudioStream({
      streamId: 'audiobox-shared-stream-08',
      deviceId: 'audiobox-go-in',
      label: 'PreSonus AudioBox GO',
      channelCount: 2,
      sampleRate: 48000,
    });
    const getUserMediaMock = vi.fn(async () => engineStream.stream);
    const mediaDevices: MediaDevicesLike = {
      enumerateDevices: vi.fn(async () => [
        {
          deviceId: 'audiobox-go-in',
          kind: 'audioinput' as MediaDeviceKind,
          label: 'PreSonus AudioBox GO',
          groupId: 'grp-audiobox',
        } as MediaDeviceInfo,
      ]),
      getUserMedia: getUserMediaMock,
    };

    const engine = new AudioEngine(undefined, {
      machineId: 'tascam-246',
      sampleRate: 48000,
      performanceProfile: 'balanced',
      mediaDevices,
      createAudioContext: sim.createAudioContext,
      createWorkletNode: sim.createWorkletNode,
    });
    enginesToDispose.push(engine);

    await engine.refreshAudioInputDevices();
    await engine.connectAudioInputDevice('audiobox-go-in');
    await engine.ensureAudioContext();

    // Even when slots don't explicitly reference the device stream, reconstructAudioContextControlled must keep it
    // while shared tester consumer holds its lease, AND AudioEngine retains the live stream.
    expect(getUserMediaMock).toHaveBeenCalledTimes(1);

    const runner = new ControlledProfileComparisonRunner();
    const report = await runner.run(buildControllerFromEngine(engine), {
      inputDeviceId: 'audiobox-go-in',
      inputChannelIndex: 0,
      cycleCount: 3,
      trialsPerBlock: 5,
      stabilizationWindowMs: 12,
      interTrialPauseMs: 4,
      interBlockPauseMs: 4,
      captureWindowMs: 180,
      workletModuleUrl: '/mock/loopbackProbeWorklet.js',
      createWorkletNode: sim.createWorkletNode,
      mediaDevices: { getUserMedia: getUserMediaMock },
    });

    expect(report.verdict).toBe('LOW_LATENCY_MEJORA');
    expect(report.limitationDetected).toBe(false);
    expect(report.abortedByUser).toBe(false);

    // CRITICAL: Single shared MediaStream preserved across all rebuilds, 0 extra getUserMedia calls
    expect(getUserMediaMock).toHaveBeenCalledTimes(1);
    expect(report.hardwareContext.sharedStreamId).toBe('audiobox-shared-stream-08');
    expect(report.hardwareContext.sharedStreamPreservedAcrossAllRebuilds).toBe(true);
    expect(report.hardwareContext.extraStreamsOpenedDuringTest).toBe(0);
    expect(report.hardwareContext.distinctStreamIds).toEqual(['audiobox-shared-stream-08']);
    expect(engineStream.stopSpy).not.toHaveBeenCalled();

    // Rebuilds genuinely occurred (C1-L1, C1-B2, C2-L1, C2-B1, C3-B1, C3-L1 + restore to initial balanced)
    expect(report.hardwareContext.totalRebuildsExecuted).toBeGreaterThanOrEqual(6);
    expect(report.hardwareContext.distinctAudioContextIds.length).toBeGreaterThanOrEqual(6);

    // 3 alternating cycles with return reproducibility check in C1
    expect(report.cycles).toHaveLength(3);
    expect(report.cycles[0].orderLabel).toBe('B → L');
    expect(report.cycles[0].returnBalancedMeanMs).not.toBeNull();
    expect(report.cycles[1].orderLabel).toBe('L → B');
    expect(report.cycles[2].orderLabel).toBe('B → L');

    // Total blocks: C1 (3 blocks) + C2 (2) + C3 (2) = 7 blocks, 5 valid captures each = 35 trials
    expect(report.blocks).toHaveLength(7);
    expect(report.trials).toHaveLength(35);
    expect(report.profileStats.balanced.validTrialCount).toBe(20);
    expect(report.profileStats.lowLatency.validTrialCount).toBe(15);

    // Verify constructor received exact hints and physical RTL matches ~58.25 ms vs ~21.5 ms
    expect(report.profileStats.balanced.meanMs!).toBeGreaterThan(56);
    expect(report.profileStats.balanced.meanMs!).toBeLessThan(61);
    expect(report.profileStats.lowLatency.meanMs!).toBeGreaterThan(20);
    expect(report.profileStats.lowLatency.meanMs!).toBeLessThan(24);
    expect(report.varianceDecomposition.betweenProfileDifference.absoluteDiffMs!).toBeLessThan(-30);
    expect(report.varianceDecomposition.betweenProfileDifference.consistentDirectionAcrossCycles).toBe(
      true
    );

    // Capture independence audit
    expect(report.captureIndependenceAudit.allTrialIdsUnique).toBe(true);
    expect(report.captureIndependenceAudit.distinctTrialIds).toBe(35);
    expect(report.captureIndependenceAudit.monotonicallyIncreasingFramesPerContext).toBe(true);
    for (const block of report.blocks) {
      expect(block.constructorLatencyHintVerified).toBe(true);
      expect(block.latencyHintPassedToConstructor).toBe(block.expectedLatencyHint);
      expect(block.streamPreservedAcrossRebuild).toBe(true);
      for (const trial of block.trials) {
        expect(trial.latencyHintPassedToConstructor).toBe(block.expectedLatencyHint);
        expect(trial.contextSampleRate).toBe(48000);
        expect(trial.trackSampleRate).toBe(48000);
        expect(trial.emitStartFrame).not.toBeNull();
        expect(trial.correlation).toBeGreaterThan(0.95);
        expect(trial.valid).toBe(true);
      }
    }

    // Post-test integrity & initial profile restored
    expect(report.integrity.passed).toBe(true);
    expect(report.integrity.initialProfileRestored).toBe(true);
    expect(report.integrity.finalProfile).toBe('balanced');
    expect(report.integrity.testerConsumersRemaining).toBe(0);
    expect(report.integrity.unexpectedStreamsCount).toBe(0);
    expect(engine.getPerformanceProfile()).toBe('balanced');
    expect(engine.getAppliedAudioContextLatencyHint()).toBe('balanced');
    expect(engine.getOpenEngineStreamIds()).toEqual(['audiobox-shared-stream-08']);
  }, 30000);

  it('declara honestamente INCONCLUSO cuando ambos perfiles arrojan 82,54 ms idénticos (y verifica capturas independientes)', async () => {
    const exact8254Ms = (3962 / 48000) * 1000; // 82.541666... ms (PreSonus WASAPI shared-mode observation)
    const sim = createProfileAwareLoopbackSimulation({
      sampleRate: 48000,
      latencyMsForHint: () => exact8254Ms,
    });
    cleanups.push(sim.stopPump);

    const engineStream = createMockAudioStream({
      streamId: 'audiobox-shared-8254',
      deviceId: 'audiobox-go-in',
      label: 'PreSonus AudioBox GO',
      sampleRate: 48000,
    });
    const getUserMediaMock = vi.fn(async () => engineStream.stream);
    const engine = new AudioEngine(undefined, {
      machineId: 'tascam-246',
      sampleRate: 48000,
      performanceProfile: 'balanced',
      mediaDevices: {
        enumerateDevices: vi.fn(async () => [
          {
            deviceId: 'audiobox-go-in',
            kind: 'audioinput' as MediaDeviceKind,
            label: 'PreSonus AudioBox GO',
            groupId: 'grp-ab',
          } as MediaDeviceInfo,
        ]),
        getUserMedia: getUserMediaMock,
      },
      createAudioContext: sim.createAudioContext,
      createWorkletNode: sim.createWorkletNode,
    });
    enginesToDispose.push(engine);

    await engine.refreshAudioInputDevices();
    await engine.connectAudioInputDevice('audiobox-go-in');
    await engine.ensureAudioContext();

    const runner = new ControlledProfileComparisonRunner();
    const report: ControlledProfileComparisonReport = await runner.run(
      buildControllerFromEngine(engine),
      {
        inputDeviceId: 'audiobox-go-in',
        cycleCount: 3,
        trialsPerBlock: 3,
        stabilizationWindowMs: 10,
        interTrialPauseMs: 4,
        interBlockPauseMs: 4,
        captureWindowMs: 220,
        workletModuleUrl: '/mock/loopbackProbeWorklet.js',
        createWorkletNode: sim.createWorkletNode,
      }
    );

    expect(report.verdict).toBe('INCONCLUSO');
    expect(report.captureIndependenceAudit.allTrialIdsUnique).toBe(true);
    expect(report.captureIndependenceAudit.monotonicallyIncreasingFramesPerContext).toBe(true);
    expect(report.captureIndependenceAudit.identicalRoundTripMsAcrossTrials).toBe(true);
    expect(report.captureIndependenceAudit.explanation).toContain('frames de emisión estrictamente crecientes');
    expect(report.captureIndependenceAudit.explanation).toContain('verificado');
    expect(report.profileStats.balanced.meanMs!).toBeCloseTo(82.54166, 2);
    expect(report.profileStats.lowLatency.meanMs!).toBeCloseTo(82.54166, 2);
    expect(
      Math.abs(report.varianceDecomposition.betweenProfileDifference.absoluteDiffMs ?? 99)
    ).toBeLessThan(0.05);

    const summary = formatControlledProfileComparisonSummary(report);
    expect(summary).toContain('Veredicto: INCONCLUSO');
    expect(summary).toContain('1) Intra-ciclo');
    expect(summary).toContain('2) Entre reconstrucciones');
    expect(summary).toContain('3) Entre perfiles');
    expect(summary).not.toContain('unidireccional');
  }, 30000);

  it('detiene Prueba G y registra LIMITACIÓN si el stream compartido muere al reconstruir (sin abrir stream independiente)', async () => {
    const sim = createProfileAwareLoopbackSimulation({
      sampleRate: 48000,
      latencyMsForHint: (hint) => (hint === 'interactive' ? 20 : 50),
    });
    cleanups.push(sim.stopPump);

    const engineStream = createMockAudioStream({
      streamId: 'audiobox-ephemeral-stream',
      deviceId: 'audiobox-go-in',
      label: 'PreSonus AudioBox GO',
      sampleRate: 48000,
    });
    const getUserMediaMock = vi.fn(async () => engineStream.stream);
    const mgr = new SharedMediaStreamManager();
    mgr.registerStream({
      stream: engineStream.stream,
      deviceId: 'audiobox-go-in',
      ownerConsumerId: 'audio-engine:device:audiobox-go-in',
      ownerRole: 'audio-engine',
      permitsOwnerClose: false,
      channelCount: 2,
      sampleRate: 48000,
    });

    let currentCtx = sim.createAudioContext({ latencyHint: 'balanced', sampleRate: 48000 });
    let profile: PerformanceProfileId = 'balanced';
    let appliedHint: AudioContextLatencyCategory = 'balanced';
    let rebuildCount = 0;

    const controller: HardwareValidationController = {
      getDiagnostics: () =>
        ({
          machineId: 'tascam-246',
          machineName: 'Tascam 246',
          overallStatus: 'green',
          category: 'none',
          summaryText: 'OK',
          actionHint: '',
          environment: {
            secureContext: true,
            permissionsPolicyAllowed: true,
            mediaDevicesAvailable: true,
            permissionState: 'granted',
          },
          audioEngine: {
            backend: 'audioworklet',
            contextState: currentCtx.state,
            transportState: 'STOP',
            auxLoopbackActive: false,
            selectedOutputDeviceId: 'audiobox-go-out',
            outputSinkApplied: true,
            outputSinkWarning: null,
            deviceSampleRate: 48000,
            projectSampleRate: 48000,
            srcActive: false,
            sampleRateMismatchWarning: null,
            pcmBitDepth: 24,
            error: null,
            status: 'green',
            performanceProfile: profile,
            performanceInstrumentationEnabled: false,
            performanceStats: null,
            latencyBreakdown: {
              requestedLatencyHint: resolvePerformanceProfile(profile).audioContextLatencyHint,
              appliedLatencyHint: appliedHint,
              latencyHintRebuildPending: false,
            } as ConnectionDiagnosticsSnapshot['audioEngine']['latencyBreakdown'],
          },
          detectedInputs: [
            {
              deviceId: 'audiobox-go-in',
              label: 'PreSonus AudioBox GO',
              groupId: 'grp-ab',
              channelCount: 2,
              connected: true,
              isVirtual: false,
            },
          ],
          detectedOutputs: [{ deviceId: 'audiobox-go-out', label: 'AudioBox Out' }],
          hasEnumeratedDevices: true,
          micConnected: true,
          availablePhysicalInputs: 2,
          lastError: null,
          channels: [
            {
              channelIndex: 0,
              channelNumber: 1,
              inputSelect: 'mic-line',
              monitorEnabled: false,
              monitorLevel: 0,
              status: 'green',
              statusText: 'OK',
            } as ConnectionDiagnosticsSnapshot['channels'][0],
          ],
          outputs: {} as ConnectionDiagnosticsSnapshot['outputs'],
        }) as ConnectionDiagnosticsSnapshot,
      getMainAudioContext: () => currentCtx,
      checkSafety: () => ({
        safe: true,
        reasons: [],
        transportState: 'STOP',
        activeMonitorChannels: [],
        recordingActive: false,
        playbackActive: false,
        auxLoopbackActive: false,
      }),
      getControlledReinitStatus: () => {
        const hint = resolvePerformanceProfile(profile).audioContextLatencyHint;
        return {
          requestedProfile: profile,
          requestedLatencyHint: hint,
          appliedLatencyHint: appliedHint,
          requiresControlledReinit: false,
          reason: null,
          lastConstructorOptions: {
            requestedLatencyHint: hint,
            passedLatencyHint: appliedHint,
            requestedSampleRate: 48000,
            passedSampleRate: 48000,
            usedFallbackWithoutOptions: false,
            createdAtIso: '2026-12-17T10:00:00.000Z',
          },
        };
      },
      setPerformanceProfile: async (next) => {
        profile = next;
      },
      getPerformanceProfile: () => profile,
      reconstructAudioContextControlled: async (opts) => {
        const prevCtx = currentCtx;
        const nextProfile = opts?.targetProfile ?? profile;
        profile = nextProfile;
        const hint = resolvePerformanceProfile(nextProfile).audioContextLatencyHint;
        rebuildCount += 1;
        await prevCtx.close();
        // Browser drops the MediaStream track when closing the first AudioContext for low-latency!
        if (nextProfile === 'low-latency') {
          engineStream.forceEndTrack();
        }
        currentCtx = sim.createAudioContext({ latencyHint: hint, sampleRate: 48000 });
        appliedHint = hint;
        return {
          ok: true,
          rebuilt: true,
          audioContext: currentCtx,
          previousAudioContext: prevCtx,
          backend: 'audioworklet',
          sampleRate: 48000,
          appliedLatencyHint: hint,
          requestedLatencyHint: hint,
          constructorOptionsPassed: {
            requestedLatencyHint: hint,
            passedLatencyHint: hint,
            requestedSampleRate: 48000,
            passedSampleRate: 48000,
            usedFallbackWithoutOptions: false,
            createdAtIso: '2026-12-17T10:00:00.000Z',
          },
          preservedStreamCount: 0,
          reboundStreamCount: 0,
          droppedDeadStreamIds: ['audiobox-ephemeral-stream'],
        };
      },
      getSharedMediaStreamManager: () => mgr,
      inspectSharedStreamCompatibility: (p) =>
        mgr.inspectCompatibility({ ...p, ownerRoleFilter: 'audio-engine' }),
      acquireSharedInputStream: (p) =>
        mgr.acquireLease({ ...p, ownerRoleFilter: 'audio-engine' }),
      getEngineOpenStreamIds: () =>
        mgr
          .listManagedStreams()
          .filter((s) => s.ownerRole === 'audio-engine' && s.active)
          .map((s) => s.streamId),
      getReconstructCount: () => rebuildCount,
    };

    const runner = new ControlledProfileComparisonRunner();
    const report = await runner.run(controller, {
      inputDeviceId: 'audiobox-go-in',
      cycleCount: 3,
      trialsPerBlock: 3,
      stabilizationWindowMs: 10,
      interTrialPauseMs: 4,
      interBlockPauseMs: 4,
      captureWindowMs: 180,
      workletModuleUrl: '/mock/loopbackProbeWorklet.js',
      createWorkletNode: sim.createWorkletNode,
      mediaDevices: { getUserMedia: getUserMediaMock },
    });

    expect(report.verdict).toBe('LIMITACIÓN');
    expect(report.limitationDetected).toBe(true);
    expect(report.limitationReason).toContain('MediaStream');
    expect(getUserMediaMock).not.toHaveBeenCalled();
    expect(report.hardwareContext.extraStreamsOpenedDuringTest).toBe(0);
    expect(report.integrity.initialProfileRestored).toBe(true);
    expect(report.integrity.finalProfile).toBe('balanced');
    expect(report.integrity.testerConsumersRemaining).toBe(0);
  }, 15000);

  it('detecta LIMITACIÓN si el constructor cae a fallback sin latencyHint interactive al reconstruir', async () => {
    const sim = createProfileAwareLoopbackSimulation({
      sampleRate: 48000,
      latencyMsForHint: () => 50,
      dropOptionsInConstructorOnLowLatency: true,
    });
    cleanups.push(sim.stopPump);

    const engineStream = createMockAudioStream({
      streamId: 'audiobox-fallback-test',
      deviceId: 'audiobox-go-in',
      label: 'PreSonus AudioBox GO',
      sampleRate: 48000,
    });
    const engine = new AudioEngine(undefined, {
      machineId: 'tascam-246',
      sampleRate: 48000,
      performanceProfile: 'balanced',
      mediaDevices: {
        enumerateDevices: vi.fn(async () => [
          {
            deviceId: 'audiobox-go-in',
            kind: 'audioinput' as MediaDeviceKind,
            label: 'PreSonus AudioBox GO',
            groupId: 'grp-ab',
          } as MediaDeviceInfo,
        ]),
        getUserMedia: vi.fn(async () => engineStream.stream),
      },
      createAudioContext: sim.createAudioContext,
      createWorkletNode: sim.createWorkletNode,
    });
    enginesToDispose.push(engine);

    await engine.refreshAudioInputDevices();
    await engine.connectAudioInputDevice('audiobox-go-in');
    await engine.ensureAudioContext();

    const runner = new ControlledProfileComparisonRunner();
    const report = await runner.run(buildControllerFromEngine(engine), {
      inputDeviceId: 'audiobox-go-in',
      cycleCount: 3,
      trialsPerBlock: 3,
      stabilizationWindowMs: 10,
      interTrialPauseMs: 4,
      interBlockPauseMs: 4,
      captureWindowMs: 180,
      workletModuleUrl: '/mock/loopbackProbeWorklet.js',
      createWorkletNode: sim.createWorkletNode,
    });

    expect(report.verdict).toBe('LIMITACIÓN');
    expect(report.limitationDetected).toBe(true);
    expect(report.limitationReason).toContain('interactive');
    expect(report.integrity.initialProfileRestored).toBe(true);
    expect(report.integrity.testerConsumersRemaining).toBe(0);
    expect(engine.getPerformanceProfile()).toBe('balanced');
  }, 15000);

  it('permite cancelación limpia mid-ensayo, restaura perfil inicial y libera el lease del tester', async () => {
    const sim = createProfileAwareLoopbackSimulation({
      sampleRate: 48000,
      latencyMsForHint: (hint) => (hint === 'interactive' ? 21 : 55),
    });
    cleanups.push(sim.stopPump);

    const engineStream = createMockAudioStream({
      streamId: 'audiobox-abort-stream',
      deviceId: 'audiobox-go-in',
      label: 'PreSonus AudioBox GO',
      sampleRate: 48000,
    });
    const engine = new AudioEngine(undefined, {
      machineId: 'tascam-246',
      sampleRate: 48000,
      performanceProfile: 'balanced',
      mediaDevices: {
        enumerateDevices: vi.fn(async () => [
          {
            deviceId: 'audiobox-go-in',
            kind: 'audioinput' as MediaDeviceKind,
            label: 'PreSonus AudioBox GO',
            groupId: 'grp-ab',
          } as MediaDeviceInfo,
        ]),
        getUserMedia: vi.fn(async () => engineStream.stream),
      },
      createAudioContext: sim.createAudioContext,
      createWorkletNode: sim.createWorkletNode,
    });
    enginesToDispose.push(engine);

    await engine.refreshAudioInputDevices();
    await engine.connectAudioInputDevice('audiobox-go-in');
    await engine.ensureAudioContext();

    const runner = new ControlledProfileComparisonRunner();
    let abortedAlready = false;
    const report = await runner.run(buildControllerFromEngine(engine), {
      inputDeviceId: 'audiobox-go-in',
      cycleCount: 3,
      trialsPerBlock: 5,
      stabilizationWindowMs: 12,
      interTrialPauseMs: 4,
      interBlockPauseMs: 4,
      captureWindowMs: 180,
      workletModuleUrl: '/mock/loopbackProbeWorklet.js',
      createWorkletNode: sim.createWorkletNode,
      onProgress: (p) => {
        if (!abortedAlready && p.phase === 'measuring-block' && p.blockIndex >= 2) {
          abortedAlready = true;
          runner.abort('Cancelado en Bloque 2 para prueba de seguridad');
        }
      },
    });

    expect(report.verdict).toBe('ABORTADO');
    expect(report.abortedByUser).toBe(true);
    expect(report.integrity.initialProfileRestored).toBe(true);
    expect(report.integrity.finalProfile).toBe('balanced');
    expect(report.integrity.testerConsumersRemaining).toBe(0);
    expect(engine.getPerformanceProfile()).toBe('balanced');
    expect(engine.getAppliedAudioContextLatencyHint()).toBe('balanced');
    expect(engineStream.stopSpy).not.toHaveBeenCalled();
  }, 15000);

  it('calibración segura no aborta en intento #1 cuando gain=0.12 cae por debajo de ruido de fondo; escala ganancia digital y completa Prueba G', async () => {
    const sim = createProfileAwareLoopbackSimulation({
      sampleRate: 48000,
      latencyMsForHint: (hint) => (hint === 'interactive' ? 24 : 58),
      // Weak physical return (~0.24x) + measurable electrical noise (~0.025 peak):
      // At initial gain 0.12, chirp peak ~0.036 < 1.8 * 0.025 = 0.045 (previously aborted immediately at 1.027s!).
      // With safe step-up (0.12 -> 0.198 -> 0.327), attempt 2/3 passes cleanly.
      loopbackGain: 0.28,
      noiseAmplitude: 0.025,
    });
    cleanups.push(sim.stopPump);

    const engineStream = createMockAudioStream({
      streamId: 'audiobox-stepup-stream',
      deviceId: 'audiobox-go-in',
      label: 'PreSonus AudioBox GO',
      sampleRate: 48000,
    });
    const engine = new AudioEngine(undefined, {
      machineId: 'tascam-246',
      sampleRate: 48000,
      performanceProfile: 'balanced',
      mediaDevices: {
        enumerateDevices: vi.fn(async () => [
          {
            deviceId: 'audiobox-go-in',
            kind: 'audioinput' as MediaDeviceKind,
            label: 'PreSonus AudioBox GO',
            groupId: 'grp-ab',
          } as MediaDeviceInfo,
        ]),
        getUserMedia: vi.fn(async () => engineStream.stream),
      },
      createAudioContext: sim.createAudioContext,
      createWorkletNode: sim.createWorkletNode,
    });
    enginesToDispose.push(engine);

    await engine.refreshAudioInputDevices();
    await engine.connectAudioInputDevice('audiobox-go-in');
    await engine.ensureAudioContext();

    const runner = new ControlledProfileComparisonRunner();
    const report = await runner.run(buildControllerFromEngine(engine), {
      inputDeviceId: 'audiobox-go-in',
      cycleCount: 2,
      trialsPerBlock: 3,
      stabilizationWindowMs: 10,
      interTrialPauseMs: 4,
      interBlockPauseMs: 4,
      captureWindowMs: 180,
      workletModuleUrl: '/mock/loopbackProbeWorklet.js',
      createWorkletNode: sim.createWorkletNode,
    });

    expect(report.calibrationDiagnostic.status).toBe('APROBADA');
    expect(report.calibrationDiagnostic.attempts.length).toBeGreaterThanOrEqual(2);
    expect(report.calibrationDiagnostic.attempts[0].valid).toBe(false);
    expect(report.calibrationDiagnostic.attempts[0].invalidReason).toBe('excessive-noise');
    expect(report.hardwareContext.calibratedGain).toBeGreaterThan(0.12);
    expect(report.hardwareContext.calibratedGain).toBeLessThanOrEqual(0.5);
    expect(report.verdict).toBe('LOW_LATENCY_MEJORA');
    expect(report.integrity.passed).toBe(true);
  }, 30000);

  it('cuando no existe retorno físico (cable desconectado), rechaza con diagnóstico numérico completo, ruteo y checklist sin falsear medición', async () => {
    const sim = createProfileAwareLoopbackSimulation({
      sampleRate: 48000,
      latencyMsForHint: () => 58,
      loopbackGain: 0,
      noiseAmplitude: 0.002,
    });
    cleanups.push(sim.stopPump);

    const engineStream = createMockAudioStream({
      streamId: 'audiobox-open-loop',
      deviceId: 'audiobox-go-in',
      label: 'PreSonus AudioBox GO',
      sampleRate: 48000,
    });
    const engine = new AudioEngine(undefined, {
      machineId: 'tascam-246',
      sampleRate: 48000,
      performanceProfile: 'balanced',
      mediaDevices: {
        enumerateDevices: vi.fn(async () => [
          {
            deviceId: 'audiobox-go-in',
            kind: 'audioinput' as MediaDeviceKind,
            label: 'PreSonus AudioBox GO',
            groupId: 'grp-ab',
          } as MediaDeviceInfo,
        ]),
        getUserMedia: vi.fn(async () => engineStream.stream),
      },
      createAudioContext: sim.createAudioContext,
      createWorkletNode: sim.createWorkletNode,
    });
    enginesToDispose.push(engine);

    await engine.refreshAudioInputDevices();
    await engine.connectAudioInputDevice('audiobox-go-in');
    await engine.ensureAudioContext();

    const runner = new ControlledProfileComparisonRunner();
    const report = await runner.run(buildControllerFromEngine(engine), {
      inputDeviceId: 'audiobox-go-in',
      cycleCount: 2,
      trialsPerBlock: 3,
      stabilizationWindowMs: 10,
      interTrialPauseMs: 4,
      interBlockPauseMs: 4,
      captureWindowMs: 180,
      workletModuleUrl: '/mock/loopbackProbeWorklet.js',
      createWorkletNode: sim.createWorkletNode,
    });

    expect(report.verdict).toBe('INVÁLIDO');
    expect(report.calibrationDiagnostic.status).toBe('RECHAZADA');
    expect(report.calibrationDiagnostic.signalReceived).toBe(false);
    expect(report.calibrationDiagnostic.attempts.length).toBeGreaterThanOrEqual(3);
    expect(report.calibrationDiagnostic.noiseFloorRms).toBeGreaterThan(0.0005);
    expect(report.calibrationDiagnostic.validSampleCount).toBeGreaterThan(0);
    expect(report.calibrationDiagnostic.routingVerification.generatorOutputChannel).toBe(1);
    expect(report.calibrationDiagnostic.routingVerification.captureInputChannel).toBe(1);
    expect(report.calibrationDiagnostic.rejectionReason).toBeTruthy();
    expect(report.calibrationDiagnostic.actionableChecklist.length).toBeGreaterThan(0);
    expect(report.hardwareContext.calibratedGain).toBeNull();
    expect(report.integrity.passed).toBe(true);

    const summary = formatControlledProfileComparisonSummary(report);
    expect(summary).toContain('Diagnóstico de Señal de Loopback');
    expect(summary).toContain('Estado: RECHAZADA');
    expect(summary).toContain('Señal recibida: NO');
  }, 15000);

  it('aborta calibración inmediatamente sin subir ganancia si detecta clipping incluso al nivel mínimo', async () => {
    const sim = createProfileAwareLoopbackSimulation({
      sampleRate: 48000,
      latencyMsForHint: () => 58,
      loopbackGain: 25, // 0.06 * 25 = saturated to 1.0
    });
    cleanups.push(sim.stopPump);

    const engineStream = createMockAudioStream({
      streamId: 'audiobox-clip-loop',
      deviceId: 'audiobox-go-in',
      label: 'PreSonus AudioBox GO',
      sampleRate: 48000,
    });
    const engine = new AudioEngine(undefined, {
      machineId: 'tascam-246',
      sampleRate: 48000,
      performanceProfile: 'balanced',
      mediaDevices: {
        enumerateDevices: vi.fn(async () => [
          {
            deviceId: 'audiobox-go-in',
            kind: 'audioinput' as MediaDeviceKind,
            label: 'PreSonus AudioBox GO',
            groupId: 'grp-ab',
          } as MediaDeviceInfo,
        ]),
        getUserMedia: vi.fn(async () => engineStream.stream),
      },
      createAudioContext: sim.createAudioContext,
      createWorkletNode: sim.createWorkletNode,
    });
    enginesToDispose.push(engine);

    await engine.refreshAudioInputDevices();
    await engine.connectAudioInputDevice('audiobox-go-in');
    await engine.ensureAudioContext();

    const runner = new ControlledProfileComparisonRunner();
    const report = await runner.run(buildControllerFromEngine(engine), {
      inputDeviceId: 'audiobox-go-in',
      initialProbeGain: 0.06,
      cycleCount: 2,
      trialsPerBlock: 3,
      stabilizationWindowMs: 10,
      interTrialPauseMs: 4,
      interBlockPauseMs: 4,
      captureWindowMs: 180,
      workletModuleUrl: '/mock/loopbackProbeWorklet.js',
      createWorkletNode: sim.createWorkletNode,
    });

    expect(report.verdict).toBe('INVÁLIDO');
    expect(report.calibrationDiagnostic.status).toBe('RECHAZADA');
    expect(report.calibrationDiagnostic.clipped).toBe(true);
    expect(report.calibrationDiagnostic.suspectedCauseCategory).toBe('input-clipping');
    expect(report.calibrationDiagnostic.attempts.length).toBe(1);
    expect(report.integrity.passed).toBe(true);
  }, 15000);
});
