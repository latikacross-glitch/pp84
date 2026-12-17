// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConnectionDiagnosticsSnapshot } from '../../engine/AudioEngine';
import {
  type DiagnosticExperimentReport,
  getLogicalAudioContextId,
  PhysicalLoopbackLatencyTester,
  type PhysicalLoopbackReport,
} from '../../audio/PhysicalLoopbackLatencyTester';
import type {
  HardwareStabilityValidator,
  HardwareValidationReport,
} from '../../audio/HardwareStabilityValidator';
import type {
  ControlledProfileComparisonReport,
  ControlledProfileComparisonRunner,
} from '../../audio/ControlledProfileComparison';
import { ConnectionDiagnosticDialog } from '../../ui/dialogs/ConnectionDiagnosticDialog';

type TestTransportState = NonNullable<
  ConnectionDiagnosticsSnapshot['audioEngine']['transportState']
>;

function createMockDiagnostics(overrides?: {
  noInputs?: boolean;
  monitoringOn?: boolean;
  monitorLevel?: number;
  inputSelect?: 'mic-line' | 'tape' | 'line';
  transportState?: TestTransportState;
  auxLoopbackActive?: boolean;
  contextState?: AudioContextState | 'uninitialized';
  performanceProfile?: 'balanced' | 'low-latency';
  requestedLatencyHint?: AudioContextLatencyCategory;
  appliedLatencyHint?: AudioContextLatencyCategory | null;
  latencyHintRebuildPending?: boolean;
}): ConnectionDiagnosticsSnapshot {
  const noInputs = overrides?.noInputs ?? false;
  const monitoringOn = overrides?.monitoringOn ?? false;
  const monitorLevel = overrides?.monitorLevel ?? (monitoringOn ? 0.8 : 0);
  const inputSelect = overrides?.inputSelect ?? 'mic-line';
  const transportState = overrides?.transportState ?? 'STOP';
  const auxLoopbackActive = overrides?.auxLoopbackActive ?? false;
  const contextState = overrides?.contextState ?? 'running';
  const performanceProfile = overrides?.performanceProfile ?? 'low-latency';
  const requestedLatencyHint =
    overrides?.requestedLatencyHint ??
    (performanceProfile === 'low-latency' ? 'interactive' : 'balanced');
  const appliedLatencyHint =
    overrides?.appliedLatencyHint !== undefined
      ? overrides.appliedLatencyHint
      : requestedLatencyHint;
  const latencyHintRebuildPending = overrides?.latencyHintRebuildPending ?? false;

  return {
    machineId: 'tascam-246',
    machineName: 'Tascam 246',
    overallStatus: noInputs ? 'yellow' : 'green',
    category: noInputs ? 'no-device' : 'none',
    summaryText: 'Diagnóstico listo',
    actionHint: 'Sin acciones pendientes',
    environment: {
      secureContext: true,
      permissionsPolicyAllowed: true,
      mediaDevicesAvailable: true,
      permissionState: 'granted',
    },
    audioEngine: {
      backend: 'audioworklet',
      contextState,
      transportState,
      auxLoopbackActive,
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
      performanceProfile,
      performanceInstrumentationEnabled: false,
      performanceStats: null,
      latencyBreakdown: {
        inputLatencyMs: 10,
        outputLatencyMs: 50,
        internalBlockSize: 128,
        internalBlockMs: 2.6667,
        pdcLatencySamples: 0,
        pdcLatencyMs: 0,
        limiterLookaheadSamples: 0,
        limiterLookaheadMs: 0,
        srcLatencySamples: 0,
        srcLatencyMs: 0,
        totalEstimatedMs: 60,
        bufferProfileDecoupledFromSampleRate: true,
        isNativeSampleRate: true,
        audioContextAvailable: contextState !== 'uninitialized',
        deviceSampleRate: 48000,
        sessionSampleRate: 48000,
        backend: 'audioworklet',
        extraBackendBlockMs: 0,
        baseLatencyMs: 10,
        baseLatencyKnown: true,
        hardwareOutputLatencyMs: 40,
        reportedOutputLatencyMs: 40,
        outputLatencySource: 'outputLatency',
        timestampOutputLatencyMs: null,
        reportedCaptureLatencyMs: 10,
        reportedCaptureLatencyKnown: true,
        srcInputLatencyMs: 0,
        srcOutputLatencyMs: 0,
        calibrationOffsetMs: 0,
        residualIoOffsetMs: 0,
        manualTrimMs: 0,
        calibrationMethod: 'none',
        calibratedDeviceId: 'audiobox-go-in',
        hasPhysicalLoopbackMeasurement: false,
        physicalLoopbackMeasurementValid: false,
        latencyMeasurementStatus: 'estimated-api',
        hardwareIoLatencyFullyReported: true,
        measuredRoundTripMs: null,
        measuredAtSampleRate: null,
        measuredOutputDeviceId: null,
        measuredAtIso: null,
        sampleRateChangedSinceMeasurement: false,
        outputDeviceChangedSinceMeasurement: false,
        activeMonitorPlaybackDelaySamples: 0,
        activeMonitorPlaybackDelayMs: 0,
        appliedRecordCompensationMs: 50,
        appliedRecordCompensationSamples: 2400,
        monitoringOneWayMs: 60,
        perInputLatencyMs: [],
        perInputReportedKnown: [],
        perInputAlignmentDelaySamples: [],
        perInputSlotDiagnostics: [],
        requestedLatencyHint,
        appliedLatencyHint,
        latencyHintRebuildPending,
      },
    },
    detectedInputs: noInputs
      ? []
      : [
          {
            deviceId: 'audiobox-go-in',
            label: 'PreSonus AudioBox GO',
            groupId: 'grp-1',
            channelCount: 2,
            connected: true,
            isVirtual: false,
            profileName: 'PreSonus AudioBox GO (2×2)',
            confidence: 'high',
          },
        ],
    detectedOutputs: noInputs
      ? []
      : [
          {
            deviceId: 'audiobox-go-out',
            label: 'Speakers (PreSonus AudioBox GO)',
          },
        ],
    hasEnumeratedDevices: !noInputs,
    micConnected: !noInputs,
    availablePhysicalInputs: noInputs ? 0 : 2,
    lastError: null,
    channels: [
      {
        channelIndex: 0,
        channelNumber: 1,
        inputSelect,
        assignedDeviceId: 'audiobox-go-in',
        assignedDeviceLabel: 'PreSonus AudioBox GO',
        assignedInputChannel: 1,
        assignedInputLabel: '1 Mic/Line',
        availableDeviceChannels: 2,
        streamConnected: !noInputs,
        signalVerified: false,
        liveSignalPeak: 0,
        recArmed: false,
        armedTracks: [],
        monitorEnabled: monitoringOn,
        monitorSource: 'input',
        monitorLevel,
        status: noInputs ? 'yellow' : 'green',
        statusText: 'OK',
      },
    ],
    outputs: {
      masterFader: 0.75,
      phonesLevel: 0.5,
      auxReturnGain: 0,
      monitoringMode: 'remix',
      lineOutStatus: 'green',
      lineOutNote: 'OK',
      phonesStatus: 'green',
      phonesNote: 'OK',
      mixdownWavStatus: 'green',
      mixdownWavNote: 'OK',
    },
  };
}

function buildFakeReport(overrides?: {
  profile?: 'balanced' | 'low-latency';
  experimentMode?: PhysicalLoopbackReport['experimentMode'];
  audioContext?: AudioContext;
  appliedHint?: AudioContextLatencyCategory | null;
  avgMs?: number;
  spreadMs?: number;
  valid?: boolean;
  error?: string | null;
  baseLatencyMs?: number | null;
  outputLatencyMs?: number | null;
  captureLatencyMs?: number | null;
  ctxSampleRate?: number;
  trackSampleRate?: number | null;
  stabilizationRequestedMs?: number;
}): PhysicalLoopbackReport {
  const profile = overrides?.profile ?? 'low-latency';
  const requestedLatencyHint: AudioContextLatencyCategory =
    profile === 'low-latency' ? 'interactive' : 'balanced';
  const appliedLatencyHint =
    overrides?.appliedHint !== undefined ? overrides.appliedHint : requestedLatencyHint;
  const avgMs = overrides?.avgMs ?? 18.4;
  const spreadMs = overrides?.spreadMs ?? 0.6;
  const valid = overrides?.valid ?? true;
  const ctxSampleRate = overrides?.ctxSampleRate ?? 48000;
  const trackSampleRate =
    overrides?.trackSampleRate !== undefined ? overrides.trackSampleRate : ctxSampleRate;
  const sampleRateMismatch =
    trackSampleRate !== null && Math.abs(trackSampleRate - ctxSampleRate) >= 1;
  const stabMs = overrides?.stabilizationRequestedMs ?? 500;

  return {
    reportId: `rep-${profile}-${Math.round(avgMs * 1000)}`,
    status: valid ? 'MEDICIÓN COMPLETADA' : 'MEDICIÓN INVÁLIDA',
    measuredAtIso: '2026-12-17T06:40:00.000Z',
    experimentMode: overrides?.experimentMode ?? 'single',
    audioContextOrigin: 'principal',
    usedTemporaryAudioContext: false,
    audioContextLogicalId: getLogicalAudioContextId(overrides?.audioContext),
    performanceProfile: profile,
    requestedLatencyHint,
    appliedLatencyHint,
    audioBackend: 'audioworklet',
    workletQuantumFrames: 128,
    contextState: 'running',
    inputDeviceId: 'audiobox-go-in',
    inputDeviceLabel: 'PreSonus AudioBox GO (2×2)',
    inputChannelIndex: 0,
    outputDeviceId: 'audiobox-go-out',
    outputDeviceLabel: 'Speakers (PreSonus AudioBox GO)',
    outputChannelIndex: 0,
    outputSinkApplied: true,
    outputSinkWarning: null,
    outputDeviceInfo: {
      requestedOutputDeviceId: 'audiobox-go-out',
      requestedOutputDeviceLabel: 'Speakers (PreSonus AudioBox GO)',
      availableOutputDevicesCount: 1,
      usingDefaultSystemOutput: false,
      outputSinkApplied: true,
      outputSinkWarning: null,
    },
    inputStreamInfo: {
      selectedInputDeviceId: 'audiobox-go-in',
      selectedInputDeviceLabel: 'PreSonus AudioBox GO (2×2)',
      inputChannelIndex: 0,
      streamId: 'diag-stream-ui-1',
      trackId: 'diag-track-ui-1',
      trackLabel: 'PreSonus AudioBox GO',
      trackReadyState: 'live',
      channelCount: 2,
      reportedSampleRate: trackSampleRate,
      reportedLatencyMs: overrides?.captureLatencyMs !== undefined ? overrides.captureLatencyMs : 11,
    },
    streamAcquisitionMode: 'independent-diagnostic-stream',
    streamReuseFallbackReason: null,
    concurrentStreams: {
      verifiableByBrowser: true,
      engineOpenStreamIds: [],
      engineStreamsForSelectedDeviceCount: 0,
      sameDeviceEngineStreamDetected: false,
      diagnosticStreamsOpen: 1,
      totalObservableStreamsInTab: 1,
      note: '1 stream diagnóstico activo.',
    },
    stabilization: {
      requestedMs: stabMs,
      effectiveElapsedMs: stabMs + 3.2,
      confirmed: true,
      audioContextState: 'running',
      trackReadyState: 'live',
      discardedSamples: Math.round((stabMs / 1000) * ctxSampleRate),
      blocksProcessed: Math.ceil(((stabMs / 1000) * ctxSampleRate) / 128),
      hadInputSignalBus: true,
      inputChannelCount: 2,
      firstTrialStartIso: '2026-12-17T06:40:00.500Z',
      note: null,
    },
    sampleRate: ctxSampleRate,
    executionMode: 'audioworklet',
    averageCorrelation: valid ? 0.992 : null,
    apiEstimate: {
      baseLatencyMs: overrides?.baseLatencyMs !== undefined ? overrides.baseLatencyMs : 10,
      outputLatencyMs: overrides?.outputLatencyMs !== undefined ? overrides.outputLatencyMs : 40,
      outputLatencySource: 'outputLatency',
      captureLatencyMs: overrides?.captureLatencyMs !== undefined ? overrides.captureLatencyMs : 11,
      reportedInputSampleRate: trackSampleRate,
      reportedAudioContextSampleRate: ctxSampleRate,
      sampleRateMismatch,
    },
    measurement: valid
      ? {
          valid: true,
          invalidReason: null,
          invalidDetail: null,
          sampleRate: ctxSampleRate,
          requestedTrials: 5,
          completedTrials: 5,
          validTrials: 5,
          averageRoundTripMs: avgMs,
          averageRoundTripSamples: (avgMs / 1000) * ctxSampleRate,
          minRoundTripMs: avgMs - spreadMs / 2,
          maxRoundTripMs: avgMs + spreadMs / 2,
          variabilitySpreadMs: spreadMs,
          variabilityStdDevMs: 0.21,
          symmetricOneWayEstimateMs: avgMs / 2,
          generatorDetectorOffsetSamples: 0,
          generatorDetectorOffsetMs: 0,
          noiseFloorRms: 0.0005,
          noiseFloorPeak: 0.0018,
          trials: Array.from({ length: 5 }, (_, idx) => ({
            trialIndex: idx + 1,
            valid: true,
            invalidReason: null,
            invalidDetail: null,
            roundTripSamples: (avgMs / 1000) * ctxSampleRate,
            roundTripMs: avgMs,
            integerLagSamples: Math.round((avgMs / 1000) * ctxSampleRate),
            fractionalLagSamples: (avgMs / 1000) * ctxSampleRate,
            correlation: 0.992,
            secondaryPeakCorrelation: 0.14,
            peakToSecondaryMargin: 0.852,
            capturePeak: 0.24,
            captureRms: 0.07,
            clipped: false,
            snrDb: 42,
          })),
        }
      : null,
    warnings: sampleRateMismatch
      ? [`Desajuste ${trackSampleRate} Hz vs ${ctxSampleRate} Hz`]
      : [],
    error: overrides?.error ?? null,
  };
}

describe('Intervención 03 — UI MEDICIÓN FÍSICA DE LATENCIA en AudioContext Principal', () => {
  afterEach(() => {
    cleanup();
  });

  it('muestra etiquetas de AudioContext principal, tabla comparativa sin prellenar (Sin medir) y no mide automáticamente', () => {
    const mockMeasure = vi.fn();
    const factory = () =>
      ({
        measure: mockMeasure,
        abort: vi.fn(),
        dispose: vi.fn(),
        isActive: () => false,
      }) as unknown as PhysicalLoopbackLatencyTester;

    const { rerender } = render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({ noInputs: true }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        physicalLoopbackTesterFactory: factory,
      })
    );

    expect(screen.getByText('MEDICIÓN FÍSICA DE LATENCIA')).toBeTruthy();
    expect(screen.getByTestId('physical-loopback-origin-principal').textContent).toBe(
      'AUDIOCONTEXT PRINCIPAL — MEDICIÓN REAL'
    );
    expect(screen.getByTestId('physical-loopback-origin-no-temp').textContent).toBe(
      'AUDIOCONTEXT TEMPORAL — NO UTILIZADO'
    );
    expect(screen.getByTestId('physical-loopback-status-badge').textContent).toBe('SIN CONEXIÓN');
    expect((screen.getByTestId('physical-loopback-start-btn') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('physical-loopback-comparison-status').textContent).toBe('SIN MEDIR');
    expect(screen.getByTestId('compare-balanced-rtl').textContent).toBe('Sin medir');
    expect(screen.getByTestId('compare-lowlatency-rtl').textContent).toBe('Sin medir');
    expect(mockMeasure).not.toHaveBeenCalled();

    rerender(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({ noInputs: false }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        physicalLoopbackTesterFactory: factory,
      })
    );

    expect(screen.getByTestId('physical-loopback-status-badge').textContent).toBe('LISTO PARA MEDIR');
    expect((screen.getByTestId('physical-loopback-start-btn') as HTMLButtonElement).disabled).toBe(false);
    expect(mockMeasure).not.toHaveBeenCalled();
  });

  it('bloquea la medición con MON ON (incluso con nivel 0 o inputSelect=tape) y ofrece desactivar MON', () => {
    const onDisableMon = vi.fn();
    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({
          monitoringOn: true,
          monitorLevel: 0,
          inputSelect: 'tape',
          contextState: 'running',
        }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        onDisableExternalSoftwareMonitoring: onDisableMon,
      })
    );

    expect(screen.getByTestId('physical-loopback-safety-alert')).toBeTruthy();
    expect((screen.getByTestId('physical-loopback-start-btn') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('physical-loopback-mute-mon-btn'));
    expect(onDisableMon).toHaveBeenCalledTimes(1);
  });

  it('bloquea la medición si el transporte no está en STOP (PLAY, RECORD, PAUSE) o si AUX loopback está activo', () => {
    for (const transportState of ['PLAY', 'RECORD', 'PAUSE'] as TestTransportState[]) {
      const { unmount } = render(
        React.createElement(ConnectionDiagnosticDialog, {
          open: true,
          diagnostics: createMockDiagnostics({ transportState }),
          onClose: vi.fn(),
          onRefresh: vi.fn(),
          onConnectAudioDevice: vi.fn(),
        })
      );
      expect(screen.getByTestId('physical-loopback-safety-alert').textContent).toContain(transportState);
      expect((screen.getByTestId('physical-loopback-start-btn') as HTMLButtonElement).disabled).toBe(true);
      unmount();
    }

    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({ auxLoopbackActive: true }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
      })
    );
    expect(screen.getByTestId('physical-loopback-safety-alert').textContent).toContain('AUX Loopback');
    expect((screen.getByTestId('physical-loopback-start-btn') as HTMLButtonElement).disabled).toBe(true);
  });

  it('pasa la instancia exacta del AudioContext principal al tester, separa RTL de APIs y nunca cierra el contexto principal', async () => {
    const disposeMock = vi.fn();
    const mainCloseSpy = vi.fn(async () => {});
    const mainCtx = {
      state: 'running',
      sampleRate: 48000,
      close: mainCloseSpy,
    } as unknown as AudioContext;

    const fakeReport = buildFakeReport({
      profile: 'low-latency',
      appliedHint: 'interactive',
      avgMs: 18.4,
      spreadMs: 0.6,
    });

    const measureSpy = vi.fn(async (opts) => {
      expect(opts.audioContext).toBe(mainCtx);
      opts?.onProgress?.({
        phase: 'measuring',
        completedTrials: 2,
        totalTrials: 5,
        currentTrialIndex: 3,
      });
      return fakeReport;
    });

    const factory = () =>
      ({
        measure: measureSpy,
        abort: vi.fn(),
        dispose: disposeMock,
        isActive: () => false,
      }) as unknown as PhysicalLoopbackLatencyTester;

    const { rerender } = render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics(),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        getMainAudioContext: () => mainCtx,
        physicalLoopbackTesterFactory: factory,
      })
    );

    fireEvent.click(screen.getByTestId('physical-loopback-start-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('physical-loopback-status-badge').textContent).toBe('MEDICIÓN COMPLETADA');
    });

    expect(measureSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('physical-loopback-avg-ms').textContent).toBe('18.40 ms');
    expect(screen.getByTestId('physical-loopback-minmax-ms').textContent).toBe('18.10 / 18.70 ms');
    expect(screen.getByTestId('physical-loopback-variability-ms').textContent).toBe('0.60 ms');
    expect(screen.getByTestId('physical-loopback-valid-count').textContent).toBe('5 / 5');
    expect(screen.getByTestId('physical-loopback-avg-corr').textContent).toBe('0.992');
    expect(screen.getByTestId('physical-loopback-symmetric-estimate').textContent).toContain('9.20 ms');
    expect(screen.getByTestId('physical-loopback-api-estimates').textContent).toContain('10.00 ms');
    expect(screen.getByTestId('physical-loopback-api-estimates').textContent).toContain('40.00 ms');
    expect(screen.getByTestId('physical-loopback-start-btn').textContent).toBe('Repetir medición activa');

    rerender(
      React.createElement(ConnectionDiagnosticDialog, {
        open: false,
        diagnostics: createMockDiagnostics(),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        getMainAudioContext: () => mainCtx,
        physicalLoopbackTesterFactory: factory,
      })
    );
    expect(disposeMock).toHaveBeenCalledTimes(1);
    expect(mainCloseSpy).not.toHaveBeenCalled();
  });

  it('ejecuta Comparar A -> B (BALANCED vs LOW LATENCY) validando appliedLatencyHint y detecta comparación inválida si no aplica', async () => {
    const mainCtxBalanced = { state: 'running', sampleRate: 48000 } as unknown as AudioContext;
    const mainCtxLow = { state: 'running', sampleRate: 48000 } as unknown as AudioContext;

    const onPrepareValid = vi.fn(async (profile: 'balanced' | 'low-latency') => ({
      audioContext: profile === 'balanced' ? mainCtxBalanced : mainCtxLow,
      diagnostics: createMockDiagnostics({
        performanceProfile: profile,
        requestedLatencyHint: profile === 'low-latency' ? 'interactive' : 'balanced',
        appliedLatencyHint: profile === 'low-latency' ? 'interactive' : 'balanced',
        latencyHintRebuildPending: false,
      }),
    }));

    const validFactory = () =>
      ({
        measure: vi.fn(async (opts) =>
          buildFakeReport({
            profile: opts.performanceProfile ?? 'balanced',
            appliedHint: opts.appliedLatencyHint ?? 'balanced',
            avgMs: opts.performanceProfile === 'low-latency' ? 32.1 : 54.8,
            spreadMs: 0.4,
          })
        ),
        abort: vi.fn(),
        dispose: vi.fn(),
        isActive: () => false,
      }) as unknown as PhysicalLoopbackLatencyTester;

    const { unmount } = render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics(),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        getMainAudioContext: () => mainCtxLow,
        onPrepareLoopbackProfile: onPrepareValid,
        physicalLoopbackTesterFactory: validFactory,
      })
    );

    fireEvent.click(screen.getByTestId('physical-loopback-compare-ab-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('physical-loopback-comparison-status').textContent).toBe('COMPARACIÓN VÁLIDA');
    });

    expect(onPrepareValid).toHaveBeenNthCalledWith(1, 'balanced');
    expect(onPrepareValid).toHaveBeenNthCalledWith(2, 'low-latency');
    expect(screen.getByTestId('compare-balanced-hint').textContent).toBe('balanced');
    expect(screen.getByTestId('compare-lowlatency-hint').textContent).toBe('interactive');
    expect(screen.getByTestId('compare-balanced-rtl').textContent).toBe('54.80 ms');
    expect(screen.getByTestId('compare-lowlatency-rtl').textContent).toBe('32.10 ms');

    unmount();

    // Case where LOW LATENCY does not actually apply interactive (stays balanced) -> invalid comparison
    const onPrepareInvalid = vi.fn(async (profile: 'balanced' | 'low-latency') => ({
      audioContext: mainCtxBalanced,
      diagnostics: createMockDiagnostics({
        performanceProfile: profile,
        requestedLatencyHint: profile === 'low-latency' ? 'interactive' : 'balanced',
        appliedLatencyHint: 'balanced',
        latencyHintRebuildPending: false,
      }),
    }));

    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics(),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        getMainAudioContext: () => mainCtxBalanced,
        onPrepareLoopbackProfile: onPrepareInvalid,
        physicalLoopbackTesterFactory: validFactory,
      })
    );

    fireEvent.click(screen.getByTestId('physical-loopback-compare-ab-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('physical-loopback-comparison-status').textContent).toBe('COMPARACIÓN INVÁLIDA');
    });
    expect(screen.getByTestId('physical-loopback-status-badge').textContent).toBe('MEDICIÓN INVÁLIDA');
    expect(screen.getByTestId('compare-lowlatency-rtl').textContent).toBe('Inválida');
  });

  it('conserva métricas completas de A y B, detecta baseLatency idéntica y desajuste de sampleRate, ejecuta Modos A/B/C y exporta JSON sin redondeos', async () => {
    const mainCtxA = { state: 'running', sampleRate: 44100 } as unknown as AudioContext;
    const mainCtxB = { state: 'running', sampleRate: 44100 } as unknown as AudioContext;

    const onPrepare = vi.fn(async (profile: 'balanced' | 'low-latency') => ({
      audioContext: profile === 'balanced' ? mainCtxA : mainCtxB,
      diagnostics: createMockDiagnostics({
        performanceProfile: profile,
        requestedLatencyHint: profile === 'low-latency' ? 'interactive' : 'balanced',
        appliedLatencyHint: profile === 'low-latency' ? 'interactive' : 'balanced',
      }),
    }));

    const modeAReport: DiagnosticExperimentReport = {
      experimentId: 'exp-mode-a-1',
      mode: 'mode-a-stable',
      title: 'Modo A — Repetibilidad con AudioContext, MediaStream y nodos estables',
      startedAtIso: '2026-12-17T07:00:00.000Z',
      completedAtIso: '2026-12-17T07:00:05.000Z',
      status: 'COMPLETADO',
      rounds: [
        {
          roundIndex: 1,
          label: 'Ronda 1',
          audioContextLogicalId: getLogicalAudioContextId(mainCtxA),
          contextState: 'running',
          sampleRate: 44100,
          streamId: 'stream-a-1',
          trackId: 'track-a-1',
          reopenedStreamInRound: true,
          rebuiltAudioContextInRound: false,
          report: buildFakeReport({ profile: 'balanced', avgMs: 75.43219, ctxSampleRate: 44100, trackSampleRate: 48000 }),
        },
        {
          roundIndex: 2,
          label: 'Ronda 2',
          audioContextLogicalId: getLogicalAudioContextId(mainCtxA),
          contextState: 'running',
          sampleRate: 44100,
          streamId: 'stream-a-1',
          trackId: 'track-a-1',
          reopenedStreamInRound: false,
          rebuiltAudioContextInRound: false,
          report: buildFakeReport({ profile: 'balanced', avgMs: 75.44219, ctxSampleRate: 44100, trackSampleRate: 48000 }),
        },
        {
          roundIndex: 3,
          label: 'Ronda 3',
          audioContextLogicalId: getLogicalAudioContextId(mainCtxA),
          contextState: 'running',
          sampleRate: 44100,
          streamId: 'stream-a-1',
          trackId: 'track-a-1',
          reopenedStreamInRound: false,
          rebuiltAudioContextInRound: false,
          report: buildFakeReport({ profile: 'balanced', avgMs: 75.43219, ctxSampleRate: 44100, trackSampleRate: 48000 }),
        },
      ],
      sameAudioContextAcrossRounds: true,
      sameStreamAcrossRounds: true,
      sameNodesAcrossRounds: true,
      distinctAudioContextIds: [getLogicalAudioContextId(mainCtxA)],
      distinctStreamIds: ['stream-a-1'],
      roundAveragesMs: [75.43219, 75.44219, 75.43219],
      overallAverageMs: 75.4355233333,
      minRoundAverageMs: 75.43219,
      maxRoundAverageMs: 75.44219,
      interRoundSpreadMs: 0.01,
      interRoundStdDevMs: 0.004714,
      validRounds: 3,
      totalRounds: 3,
      concurrentStreams: {
        verifiableByBrowser: true,
        engineOpenStreamIds: ['engine-str-1'],
        engineStreamsForSelectedDeviceCount: 1,
        sameDeviceEngineStreamDetected: true,
        diagnosticStreamsOpen: 1,
        totalObservableStreamsInTab: 2,
        note: 'Concurrent stream detectado',
      },
      limitationDetected: false,
      limitationReason: null,
      alternativeMethodProposal: null,
      warnings: [],
      error: null,
    };

    const modeCReport: DiagnosticExperimentReport = {
      ...modeAReport,
      experimentId: 'exp-mode-c-1',
      mode: 'mode-c-rebuild-context',
      title: 'Modo C — Reconstrucción de AudioContext principal conservando MediaStream',
      status: 'COMPLETADO CON LIMITACIÓN',
      rounds: [modeAReport.rounds[0]],
      roundAveragesMs: [75.43219],
      validRounds: 1,
      totalRounds: 2,
      streamPreservedAcrossRebuild: false,
      limitationDetected: true,
      limitationReason: 'El track finalizó al cerrar ctx1.',
      alternativeMethodProposal: 'Comparar Modo A y Modo B.',
    };

    const writeTextMock = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const runModeAMock = vi.fn(async () => modeAReport);
    const runModeBMock = vi.fn(async () => ({ ...modeAReport, mode: 'mode-b-reopen-stream' as const }));
    const runModeCMock = vi.fn(async () => modeCReport);

    const factory = () =>
      ({
        measure: vi.fn(async (opts) =>
          buildFakeReport({
            profile: opts.performanceProfile ?? 'balanced',
            audioContext: opts.audioContext,
            appliedHint: opts.appliedLatencyHint ?? 'balanced',
            avgMs: opts.performanceProfile === 'low-latency' ? 76.123456 : 75.43219,
            baseLatencyMs: 10,
            outputLatencyMs: opts.performanceProfile === 'low-latency' ? 32 : 42,
            captureLatencyMs: 10,
            ctxSampleRate: 44100,
            trackSampleRate: 48000,
            stabilizationRequestedMs: opts.stabilizationWindowMs,
          })
        ),
        runModeAStableContextAndStream: runModeAMock,
        runModeBReopenMediaStream: runModeBMock,
        runModeCRebuildAudioContextKeepStream: runModeCMock,
        abort: vi.fn(),
        dispose: vi.fn(),
        isActive: () => false,
      }) as unknown as PhysicalLoopbackLatencyTester;

    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics(),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        getMainAudioContext: () => mainCtxA,
        onPrepareLoopbackProfile: onPrepare,
        physicalLoopbackTesterFactory: factory,
      })
    );

    // Run A -> B comparison
    fireEvent.click(screen.getByTestId('physical-loopback-compare-ab-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('physical-loopback-comparison-status').textContent).toBe('COMPARACIÓN VÁLIDA');
    });

    // Block D preserves both API latencies, capture sampleRate mismatch, and identical baseLatency observation
    expect(screen.getByTestId('compare-balanced-baselatency').textContent).toBe('10.00 ms');
    expect(screen.getByTestId('compare-lowlatency-baselatency').textContent).toBe('10.00 ms');
    expect(screen.getByTestId('compare-balanced-outputlatency').textContent).toContain('42.00 ms');
    expect(screen.getByTestId('compare-lowlatency-outputlatency').textContent).toContain('32.00 ms');
    expect(screen.getByTestId('compare-balanced-capture-rate').textContent).toContain('48000 Hz (DESAJUSTE)');
    expect(screen.getByTestId('compare-identical-baselatency-note').textContent).toContain('10.00 ms');
    expect(screen.getByTestId('physical-loopback-track-sample-rate').textContent).toBe('48000 Hz');

    // Run Mode A and Mode C
    fireEvent.click(screen.getByTestId('physical-loopback-mode-a-btn'));
    await waitFor(() => {
      expect(runModeAMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('experiment-overall-avg-ms').textContent).toBe('75.44 ms');

    fireEvent.click(screen.getByTestId('physical-loopback-mode-c-btn'));
    await waitFor(() => {
      expect(runModeCMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('experiment-limitation-box').textContent).toContain('El track finalizó');

    // Export / Copy JSON keeps exact unrounded floats, trials, rounds, stabilization, and Mode C limitation
    fireEvent.click(screen.getByTestId('physical-loopback-copy-json-btn'));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
    const exported = JSON.parse(writeTextMock.mock.calls[0][0] as string);
    expect(exported.schemaVersion).toBe('case-physical-loopback-diag-v5');
    expect(exported.abComparison.balanced.measurement.averageRoundTripMs).toBe(75.43219);
    expect(exported.abComparison.lowLatency.measurement.averageRoundTripMs).toBe(76.123456);
    expect(exported.abComparison.identicalBaseLatencyObserved).toBe(true);
    expect(exported.experiments.modeAStable.overallAverageMs).toBeCloseTo(75.4355233333, 8);
    expect(exported.experiments.modeCRebuildContext.limitationDetected).toBe(true);
  });

  it('muestra aviso honesto de reinicialización controlada sin prometer rebuild automático y botón explícito deshabilitado fuera de STOP', async () => {
    const onReinit = vi.fn(async () => {});
    const { rerender } = render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({
          performanceProfile: 'low-latency',
          requestedLatencyHint: 'interactive',
          appliedLatencyHint: 'balanced',
          latencyHintRebuildPending: true,
          transportState: 'STOP',
        }),
        isTransportBusy: false,
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        onReinitializeAudioContext: onReinit,
      })
    );

    const notice = screen.getByTestId('latency-hint-pending-notice');
    expect(notice.textContent).toContain('NO está aplicado todavía');
    expect(notice.textContent).toContain('reinicialización controlada en STOP');
    expect((screen.getByTestId('physical-loopback-start-btn') as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByTestId('physical-loopback-pending-reinit-note').textContent).toContain(
      'contexto vigente (balanced)'
    );

    const reinitBtn = screen.getByTestId('reinitialize-audiocontext-btn') as HTMLButtonElement;
    expect(reinitBtn.disabled).toBe(false);
    fireEvent.click(reinitBtn);
    await waitFor(() => {
      expect(onReinit).toHaveBeenCalledTimes(1);
    });

    rerender(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({
          performanceProfile: 'low-latency',
          requestedLatencyHint: 'interactive',
          appliedLatencyHint: 'balanced',
          latencyHintRebuildPending: true,
          transportState: 'PLAY',
        }),
        isTransportBusy: true,
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        onReinitializeAudioContext: onReinit,
      })
    );
    expect((screen.getByTestId('reinitialize-audiocontext-btn') as HTMLButtonElement).disabled).toBe(true);
  });
});

function buildFakeValidationReport(args: {
  runId: string;
  avgA: number;
  avgC: number;
  overallStatus?: 'APROBADO' | 'FALLIDO' | 'NO VERIFICABLE';
}): HardwareValidationReport {
  const overallStatus = args.overallStatus ?? 'APROBADO';
  const makeRound = (phase: 'test-a-reuse' | 'test-c-post', idx: number, avg: number) => ({
    phase,
    roundCode: `${phase === 'test-a-reuse' ? 'A' : 'C'}${idx}`,
    roundIndex: idx,
    audioContextLogicalId: 'main-ctx-#1',
    contextState: 'running',
    streamId: 'engine-audiobox-stream-1',
    trackId: 'engine-audiobox-track-1',
    streamAcquisitionMode: 'shared-engine-stream' as const,
    streamConsumerCountAtCapture: 2,
    nodesReused: !(phase === 'test-a-reuse' && idx === 1),
    report: buildFakeReport({
      profile: 'balanced',
      appliedHint: 'balanced',
      avgMs: avg + idx * 0.012345,
      spreadMs: 0.35,
    }),
  });

  const aRounds = [1, 2, 3].map((i) => makeRound('test-a-reuse', i, args.avgA));
  const cRounds = [1, 2, 3].map((i) => makeRound('test-c-post', i, args.avgC));

  return {
    schemaVersion: 'case-hardware-stability-validator-v1',
    runId: args.runId,
    startedAtIso: '2026-12-17T08:00:00.000Z',
    completedAtIso: '2026-12-17T08:00:12.000Z',
    durationMs: 12000,
    executionStatus: overallStatus === 'FALLIDO' ? 'FALLIDO' : 'COMPLETADO',
    abortReason: null,
    acquisitionModeUsed: 'shared-engine-stream',
    independentStreamAuthorizedByUser: false,
    preparation: {
      passed: true,
      requiresIndependentConsent: false,
      incompatibilityReason: null,
      incompatibilityDetail: null,
      checks: [
        { id: 'transport-stop', label: 'Transporte en STOP', passed: true, detail: 'OK' },
      ],
      sharedStreamReusePossible: true,
      audioContextLogicalId: 'main-ctx-#1',
      audioContextState: 'running',
      audioBackend: 'audioworklet',
      deviceSampleRate: 48000,
      projectSampleRate: 48000,
      selectedInputDeviceId: 'audiobox-go-in',
      selectedInputDeviceLabel: 'PreSonus AudioBox GO (2×2)',
      selectedOutputDeviceId: 'audiobox-go-out',
      selectedOutputDeviceLabel: 'Speakers (PreSonus AudioBox GO)',
      audioBoxDetected: true,
      baselineProfile: 'balanced',
      baselineAppliedLatencyHint: 'balanced',
      baselineEngineStreamIds: ['engine-audiobox-stream-1'],
      baselineSharedEntry: {
        streamId: 'engine-audiobox-stream-1',
        consumerCount: 1,
        channelCount: 2,
        sampleRate: 48000,
        trackReadyState: 'live',
      },
      warnings: [],
      error: null,
    },
    calibration: {
      passed: true,
      routeVerified: true,
      initialProbeGain: 0.12,
      calibratedGain: 0.12,
      minAllowedGain: 0.06,
      maxAllowedGain: 0.45,
      noiseFloorRms: 0.0004,
      noiseFloorPeak: 0.0012,
      clippingDetected: false,
      feedbackRiskDetected: false,
      steps: [],
      abortReason: null,
    },
    initialState: {
      audioContextLogicalId: 'main-ctx-#1',
      audioContextState: 'running',
      audioBackend: 'audioworklet',
      deviceSampleRate: 48000,
      projectSampleRate: 48000,
      performanceProfile: 'balanced',
      requestedLatencyHint: 'balanced',
      appliedLatencyHint: 'balanced',
      requiresControlledReinit: false,
      inputDeviceId: 'audiobox-go-in',
      inputDeviceLabel: 'PreSonus AudioBox GO (2×2)',
      outputDeviceId: 'audiobox-go-out',
      outputDeviceLabel: 'Speakers (PreSonus AudioBox GO)',
      streamAcquisitionMode: 'shared-engine-stream',
      initialStreamId: 'engine-audiobox-stream-1',
      initialConsumerCount: 1,
      calibratedGeneratorGain: 0.12,
    },
    reuseTest: {
      completed: true,
      requestedRounds: 3,
      validRounds: 3,
      interRoundPauseMs: 1000,
      stabilizationWindowMs: 500,
      rounds: aRounds,
      roundAveragesMs: aRounds.map((r) => r.report.measurement!.averageRoundTripMs),
      overallAverageMs: args.avgA,
      minRoundAverageMs: args.avgA,
      maxRoundAverageMs: args.avgA + 0.037,
      interRoundSpreadMs: 0.037,
      interRoundStdDevMs: 0.015,
      distinctAudioContextIds: ['main-ctx-#1'],
      distinctStreamIds: ['engine-audiobox-stream-1'],
      sameAudioContextAcrossRounds: true,
      sameStreamAcrossRounds: true,
      sameNodesAcrossRounds: true,
      streamDuplicatedBetweenRounds: false,
      unexpectedContextRebuildDetected: false,
      streamDroppedDuringPhase: false,
      warnings: [],
      error: null,
    },
    persistenceTest: {
      completed: true,
      baselineProfile: 'balanced',
      baselineAppliedLatencyHint: 'balanced',
      restoredOriginalProfile: true,
      transitions: [
        {
          stepIndex: 1,
          actionLabel: 'BALANCED → LOW LATENCY',
          targetProfile: 'low-latency',
          requestedLatencyHint: 'interactive',
          appliedLatencyHintBefore: 'balanced',
          appliedLatencyHintAfter: 'balanced',
          requiresControlledReinitExpected: true,
          requiresControlledReinitActual: true,
          honestPendingFlagMatches: true,
          audioContextIdBefore: 'main-ctx-#1',
          audioContextIdAfter: 'main-ctx-#1',
          sameAudioContextInstance: true,
          reconstructTriggered: false,
          streamStillLive: true,
          streamIdsBefore: ['engine-audiobox-stream-1'],
          streamIdsAfter: ['engine-audiobox-stream-1'],
          newStreamCreated: false,
          passed: true,
          note: 'OK',
        },
      ],
      zeroAudioContextRebuilds: true,
      zeroNewStreamsOpened: true,
      honestLatencyHintPolicyVerified: true,
      passed: true,
      warnings: [],
      error: null,
    },
    postTest: {
      summary: {
        completed: true,
        requestedRounds: 3,
        validRounds: 3,
        interRoundPauseMs: 1000,
        stabilizationWindowMs: 500,
        rounds: cRounds,
        roundAveragesMs: cRounds.map((r) => r.report.measurement!.averageRoundTripMs),
        overallAverageMs: args.avgC,
        minRoundAverageMs: args.avgC,
        maxRoundAverageMs: args.avgC + 0.037,
        interRoundSpreadMs: 0.037,
        interRoundStdDevMs: 0.015,
        distinctAudioContextIds: ['main-ctx-#1'],
        distinctStreamIds: ['engine-audiobox-stream-1'],
        sameAudioContextAcrossRounds: true,
        sameStreamAcrossRounds: true,
        sameNodesAcrossRounds: true,
        streamDuplicatedBetweenRounds: false,
        unexpectedContextRebuildDetected: false,
        streamDroppedDuringPhase: false,
        warnings: [],
        error: null,
      },
      comparisonVsA: {
        pruebaAAverageMs: args.avgA,
        pruebaCAverageMs: args.avgC,
        deltaMs: args.avgC - args.avgA,
        pruebaASpreadMs: 0.037,
        pruebaCSpreadMs: 0.037,
        pruebaAStdDevMs: 0.015,
        pruebaCStdDevMs: 0.015,
        combinedSpreadMs: 0.12,
        combinedStdDevMs: 0.04,
        sameAudioContextAcrossAAndC: true,
        sameStreamAcrossAAndC: true,
        sameNodesAcrossAAndC: true,
        sameProfileEffectivelyRunning: true,
        comparisonNote: `Prueba A = ${args.avgA.toFixed(2)} ms · Prueba C = ${args.avgC.toFixed(2)} ms`,
      },
    },
    integrity: {
      passed: true,
      checks: [
        {
          id: 'same-audiocontext-instance',
          label: 'Mismo AudioContext que al inicio',
          passed: true,
          detail: 'main-ctx-#1',
        },
        {
          id: 'tester-leases-released',
          label: 'Liberación total de leases del validador',
          passed: true,
          detail: '0 residuales',
        },
      ],
      audioContextLogicalIdAfter: 'main-ctx-#1',
      audioContextStateAfter: 'running',
      engineOpenStreamIdsAfter: ['engine-audiobox-stream-1'],
      managedStreamCountAfter: 1,
      orphanStreamIdsAfter: [],
      testerConsumersRemaining: 0,
      error: null,
    },
    conclusion: {
      overallStatus,
      latencyReductionClaimed: false,
      honestInterpretation: 'Estabilidad verificada sobre AudioContext único sin reconstrucción.',
      requirements: [
        {
          id: 'unique-audiocontext',
          label: 'AudioContext único durante toda la sesión',
          verdict: overallStatus,
          evidence: 'OK',
        },
      ],
    },
    warnings: [],
    errors: [],
  };
}

describe('Intervención 07 — UI Validador Automático de Hardware y Estabilidad', () => {
  afterEach(() => {
    cleanup();
  });

  it('muestra consentimiento explícito cuando no puede compartir el stream, permite autorizar, preserva historial sin sobrescribir y exporta JSON/Resumen íntegros', async () => {
    const writeTextMock = vi.fn(async (_txt: string) => {});
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const report1 = buildFakeValidationReport({
      runId: 'run-001',
      avgA: 24.123456,
      avgC: 24.145678,
      overallStatus: 'APROBADO',
    });
    const report2 = buildFakeValidationReport({
      runId: 'run-002',
      avgA: 25.987654,
      avgC: 26.012345,
      overallStatus: 'APROBADO',
    });

    let callCount = 0;
    const runSpy = vi.fn(async (_ctrl, opts) => {
      callCount += 1;
      if (callCount === 1) {
        expect(opts.allowIndependentStream).toBe(false);
        return {
          kind: 'consent-required' as const,
          incompatibilityReason: 'no-active-stream' as const,
          incompatibilityDetail: 'AudioEngine no tiene stream activo para PreSonus AudioBox GO.',
          preparation: report1.preparation,
        };
      }
      if (callCount === 2) {
        expect(opts.allowIndependentStream).toBe(true);
        opts.onProgress?.({
          phase: 'test-a-reuse',
          phaseLabel: 'Prueba A — Ronda A1',
          roundIndex: 1,
          totalRounds: 3,
          trialIndex: 2,
          totalTrials: 5,
          elapsedMs: 1200,
          audioContextState: 'running',
          audioContextLogicalId: 'main-ctx-#1',
          streamReadyState: 'live',
          streamId: 'diag-indep-1',
          streamAcquisitionMode: 'independent-diagnostic-stream',
          streamConsumerCount: 1,
          calibratedGain: 0.12,
          recentTrials: [
            {
              roundLabel: 'A1',
              roundIndex: 1,
              trialIndex: 1,
              roundTripMs: 24.12,
              correlation: 0.991,
              capturePeak: 0.25,
              valid: true,
              invalidReason: null,
            },
          ],
          warnings: [],
          errors: [],
        });
        return { kind: 'report' as const, report: report1 };
      }
      return { kind: 'report' as const, report: report2 };
    });

    const validatorFactory = () =>
      ({
        run: runSpy,
        abort: vi.fn(),
        isActive: () => false,
      }) as unknown as HardwareStabilityValidator;

    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({ performanceProfile: 'balanced' }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        validatorFactory,
      })
    );

    const startBtn = screen.getByTestId('auto-validator-start-btn');
    expect(startBtn.textContent).toBe('INICIAR VALIDACIÓN AUTOMÁTICA');
    fireEvent.click(startBtn);

    // Must stop cleanly and render consent prompt without auto-capturing
    await waitFor(() => {
      expect(screen.getByTestId('auto-validator-independent-consent')).toBeTruthy();
    });
    expect(screen.getByTestId('auto-validator-independent-consent').textContent).toContain(
      'AudioEngine no tiene stream activo'
    );

    // Authorize independent stream -> completes Run #1
    fireEvent.click(screen.getByTestId('auto-validator-authorize-independent-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('auto-validator-report')).toBeTruthy();
    });
    expect(screen.getByTestId('auto-validator-verdict-badge').textContent).toContain('APROBADO');
    expect(screen.getByTestId('auto-validator-rounds-table').textContent).toContain('A1');
    expect(screen.getByTestId('auto-validator-rounds-table').textContent).toContain('C3');

    // Run again -> Run #2 added to history without overwriting Run #1
    fireEvent.click(screen.getByTestId('auto-validator-start-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('auto-validator-history-bar')).toBeTruthy();
    });

    // Switch back to Run #1 in history and verify its exact unrounded values are preserved in JSON export
    fireEvent.click(screen.getByTestId('auto-validator-history-item-1'));
    fireEvent.click(screen.getByTestId('auto-validator-copy-json-btn'));

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
    const parsed = JSON.parse(writeTextMock.mock.calls[0][0] as string) as HardwareValidationReport;
    expect(parsed.runId).toBe('run-001');
    expect(parsed.reuseTest?.overallAverageMs).toBe(24.123456);
    expect(parsed.postTest.summary?.overallAverageMs).toBe(24.145678);
    expect(parsed.reuseTest?.rounds[0].report.measurement?.trials.length).toBe(5);

    // Copy summary button
    fireEvent.click(screen.getByTestId('auto-validator-copy-summary-btn'));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(2);
    });
    expect(writeTextMock.mock.calls[1][0]).toContain('ID Ejecución: run-001');
  });

  it('permite cancelar la validación automática desde la interfaz mientras se ejecuta', async () => {
    const abortSpy = vi.fn();
    let resolveRun!: (val: { kind: 'report'; report: HardwareValidationReport }) => void;

    const validatorFactory = () =>
      ({
        run: vi.fn(
          async (_ctrl, opts) =>
            new Promise((resolve) => {
              opts.onProgress?.({
                phase: 'test-a-reuse',
                phaseLabel: 'Prueba A — Ronda A1',
                roundIndex: 1,
                totalRounds: 3,
                trialIndex: 1,
                totalTrials: 5,
                elapsedMs: 400,
                audioContextState: 'running',
                audioContextLogicalId: 'main-ctx-#1',
                streamReadyState: 'live',
                streamId: 'engine-stream-1',
                streamAcquisitionMode: 'shared-engine-stream',
                streamConsumerCount: 2,
                calibratedGain: 0.12,
                recentTrials: [],
                warnings: [],
                errors: [],
              });
              resolveRun = resolve;
            })
        ),
        abort: () => {
          abortSpy();
          resolveRun({
            kind: 'report',
            report: buildFakeValidationReport({
              runId: 'run-cancelled',
              avgA: 22,
              avgC: 22,
              overallStatus: 'NO VERIFICABLE',
            }),
          });
        },
        isActive: () => true,
      }) as unknown as HardwareStabilityValidator;

    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics(),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        validatorFactory,
      })
    );

    fireEvent.click(screen.getByTestId('auto-validator-start-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('auto-validator-live-status')).toBeTruthy();
      expect(screen.getByTestId('auto-validator-cancel-btn')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('auto-validator-cancel-btn'));
    expect(abortSpy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByTestId('auto-validator-report')).toBeTruthy();
    });
    expect(screen.getByTestId('auto-validator-verdict-badge').textContent).toContain('NO VERIFICABLE');
  });

  it('Prueba G: no se auto-ejecuta al abrir, muestra estadísticas completas, descomposición de varianza, tabla de ciclos y tomas individuales al pulsar botón', async () => {
    const writeTextMock = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const fakeTestGReport: ControlledProfileComparisonReport = {
      runId: 'test-g-ui-001',
      title: 'G. COMPARACIÓN FÍSICA CONTROLADA DE PERFILES (BALANCED vs LOW LATENCY)',
      startedAtIso: '2026-12-17T10:00:00.000Z',
      completedAtIso: '2026-12-17T10:00:12.000Z',
      durationMs: 12000,
      verdict: 'LOW_LATENCY_MEJORA',
      conclusionHeadline: 'LOW LATENCY redujo la RTL física en 35.10 ms (60.52%)',
      conclusionDetail: 'Resultados consistentes en 3 ciclos con orden alternado y stream compartido preservado.',
      limitationDetected: false,
      limitationReason: null,
      abortedByUser: false,
      abortReason: null,
      hardwareContext: {
        inputDeviceId: 'audiobox-go-in',
        inputDeviceLabel: 'PreSonus AudioBox GO (2×2)',
        outputDeviceId: 'audiobox-go-out',
        outputDeviceLabel: 'Speakers (PreSonus AudioBox GO)',
        audioBoxDetected: true,
        initialProfile: 'balanced',
        initialAudioContextLogicalId: 'main-ctx-#1',
        sampleRateHz: 48000,
        audioBackend: 'audioworklet',
        sharedStreamId: 'shared-stream-audiobox',
        streamAcquisitionMode: 'shared-engine-stream',
        calibratedGain: 0.12,
        totalRebuildsExecuted: 6,
        distinctAudioContextIds: [
          'main-ctx-#1',
          'main-ctx-#2',
          'main-ctx-#3',
          'main-ctx-#4',
          'main-ctx-#5',
          'main-ctx-#6',
          'main-ctx-#7',
        ],
        distinctStreamIds: ['shared-stream-audiobox'],
        sharedStreamPreservedAcrossAllRebuilds: true,
        extraStreamsOpenedDuringTest: 0,
      },
      calibrationDiagnostic: {
        status: 'APROBADA',
        signalReceived: true,
        signalRms: 0.11,
        signalActiveRms: 0.31,
        noiseFloorRms: 0.0004,
        noiseFloorPeak: 0.0014,
        peak: 0.42,
        truePeak: 0.424,
        minLevel: -0.41,
        maxLevel: 0.42,
        snrDb: 48.8,
        activeSnrDb: 57.7,
        requiredMinSnrDb: 6.0,
        requiredMinPeakVsNoise: 0.008,
        requiredMinCorrelation: 0.55,
        requestedGain: 0.12,
        appliedGain: 0.12,
        validSampleCount: 17280,
        discardedSamples: 24000,
        actualCaptureSampleRate: 48000,
        inputChannelUsed: 'ch 1 (PreSonus AudioBox GO)',
        generatedSignalState: 'chirp-emitted(45ms@gain=0.120,chOut=1)',
        physicalOutputState: 'Speakers (PreSonus AudioBox GO) · Main Out 1/L · sink=audiobox-go-out (aplicado)',
        correlation: 0.994,
        clipped: false,
        rejectionReason: null,
        suspectedCauseCategory: 'none',
        suggestedSafeGain: null,
        actionableChecklist: [],
        routingVerification: {
          generatorOutputChannel: 1,
          generatorOutputLabel: 'Main Out 1/L (ch 1)',
          outputDeviceId: 'audiobox-go-out',
          outputDeviceLabel: 'Speakers (PreSonus AudioBox GO)',
          effectiveSinkId: 'audiobox-go-out',
          outputSinkApplied: true,
          usingDefaultSystemOutput: false,
          captureInputChannel: 1,
          captureInputLabel: 'Entrada 1 Mic/Line (ch 1)',
          inputDeviceId: 'audiobox-go-in',
          inputDeviceLabel: 'PreSonus AudioBox GO (2×2)',
          sharedStreamId: 'shared-stream-audiobox',
          sharedStreamMatchesSelectedInput: true,
          inputChannelCount: 2,
          hadInputSignalBus: true,
          trackSampleRate: 48000,
          contextSampleRate: 48000,
          digitalVsAnalogNote: 'Control digital.',
          verified: true,
          warnings: [],
        },
        attempts: [
          {
            attemptIndex: 1,
            requestedGain: 0.12,
            appliedGain: 0.12,
            valid: true,
            invalidReason: null,
            invalidDetail: null,
            signalRms: 0.11,
            signalActiveRms: 0.31,
            noiseFloorRms: 0.0004,
            noiseFloorPeak: 0.0014,
            peak: 0.42,
            truePeak: 0.424,
            minLevel: -0.41,
            maxLevel: 0.42,
            snrDb: 48.8,
            activeSnrDb: 57.7,
            requiredMinSnrDb: 6.0,
            requiredPeakRatioVsNoise: 1.8,
            requiredMinCorrelation: 0.55,
            validSampleCount: 17280,
            discardedSamples: 24000,
            captureSampleRate: 48000,
            inputChannelIndex: 0,
            inputChannelCount: 2,
            outputChannelIndex: 0,
            generatedSignalState: 'chirp-emitted(45ms@gain=0.120,chOut=1)',
            physicalOutputState: 'Speakers (PreSonus AudioBox GO)',
            correlation: 0.994,
            secondaryPeakCorrelation: 0.08,
            peakToSecondaryMargin: 0.914,
            clipped: false,
            rejectionReason: null,
          },
        ],
      },
      blocks: [],
      trials: [
        {
          trialId: 'C1-B1-t1',
          cycleIndex: 1,
          blockId: 'C1-B1',
          trialIndex: 1,
          timestampIso: '2026-12-17T10:00:02.000Z',
          audioContextLogicalId: 'main-ctx-#1',
          streamId: 'shared-stream-audiobox',
          requestedProfile: 'balanced',
          latencyHintPassedToConstructor: 'balanced',
          appliedLatencyHint: 'balanced',
          usedConstructorFallbackWithoutOptions: false,
          baseLatencyMs: 10,
          outputLatencyMs: 40,
          outputLatencySource: 'outputLatency',
          contextSampleRate: 48000,
          trackSampleRate: 48000,
          correlation: 0.994,
          peakPosition: { integerLagSamples: 2784, fractionalLagSamples: 2784.12 },
          roundTripSamples: 2784.12,
          roundTripMs: 58.0025,
          emitStartFrame: 48000,
          capturePeak: 0.42,
          captureRms: 0.11,
          valid: true,
          invalidReason: null,
          invalidDetail: null,
        },
        {
          trialId: 'C1-L1-t1',
          cycleIndex: 1,
          blockId: 'C1-L1',
          trialIndex: 1,
          timestampIso: '2026-12-17T10:00:04.000Z',
          audioContextLogicalId: 'main-ctx-#2',
          streamId: 'shared-stream-audiobox',
          requestedProfile: 'low-latency',
          latencyHintPassedToConstructor: 'interactive',
          appliedLatencyHint: 'interactive',
          usedConstructorFallbackWithoutOptions: false,
          baseLatencyMs: 4,
          outputLatencyMs: 12,
          outputLatencySource: 'outputLatency',
          contextSampleRate: 48000,
          trackSampleRate: 48000,
          correlation: 0.996,
          peakPosition: { integerLagSamples: 1099, fractionalLagSamples: 1099.2 },
          roundTripSamples: 1099.2,
          roundTripMs: 22.9,
          emitStartFrame: 48256,
          capturePeak: 0.44,
          captureRms: 0.12,
          valid: true,
          invalidReason: null,
          invalidDetail: null,
        },
      ],
      profileStats: {
        balanced: {
          profile: 'balanced',
          expectedLatencyHint: 'balanced',
          blockCount: 4,
          validTrialCount: 20,
          totalTrialCount: 20,
          meanMs: 58.0,
          medianMs: 58.0,
          minMs: 57.8,
          maxMs: 58.2,
          stdDevMs: 0.12,
          rangeMs: 0.4,
          blockMeansMs: [58.0, 58.05, 57.95, 58.0],
          baseLatencyValuesMs: [10],
          outputLatencyValuesMs: [40],
        },
        lowLatency: {
          profile: 'low-latency',
          expectedLatencyHint: 'interactive',
          blockCount: 3,
          validTrialCount: 15,
          totalTrialCount: 15,
          meanMs: 22.9,
          medianMs: 22.9,
          minMs: 22.7,
          maxMs: 23.1,
          stdDevMs: 0.11,
          rangeMs: 0.4,
          blockMeansMs: [22.9, 22.88, 22.92],
          baseLatencyValuesMs: [4],
          outputLatencyValuesMs: [12],
        },
      },
      cycles: [
        {
          cycleIndex: 1,
          orderLabel: 'B → L',
          balancedBlockId: 'C1-B1',
          lowLatencyBlockId: 'C1-L1',
          returnBalancedBlockId: 'C1-B2',
          balancedMeanMs: 58.0,
          lowLatencyMeanMs: 22.9,
          returnBalancedMeanMs: 58.05,
          diffMs: -35.1,
          percentDiff: -60.52,
          returnReproducibilityDiffMs: 0.05,
        },
        {
          cycleIndex: 2,
          orderLabel: 'L → B',
          balancedBlockId: 'C2-B1',
          lowLatencyBlockId: 'C2-L1',
          balancedMeanMs: 57.95,
          lowLatencyMeanMs: 22.88,
          diffMs: -35.07,
          percentDiff: -60.52,
          returnReproducibilityDiffMs: null,
        },
        {
          cycleIndex: 3,
          orderLabel: 'B → L',
          balancedBlockId: 'C3-B1',
          lowLatencyBlockId: 'C3-L1',
          balancedMeanMs: 58.0,
          lowLatencyMeanMs: 22.92,
          diffMs: -35.08,
          percentDiff: -60.48,
          returnReproducibilityDiffMs: null,
        },
      ],
      varianceDecomposition: {
        withinCycleVariability: {
          balancedMeanWithinStdDevMs: 0.12,
          balancedMaxWithinRangeMs: 0.3,
          lowLatencyMeanWithinStdDevMs: 0.11,
          lowLatencyMaxWithinRangeMs: 0.25,
          pooledWithinBlockStdDevMs: 0.115,
          maxWithinBlockRangeMs: 0.3,
        },
        betweenRebuildVariability: {
          balancedRebuildMeansMs: [58.0, 58.05, 57.95, 58.0],
          balancedBetweenRebuildRangeMs: 0.1,
          balancedBetweenRebuildStdDevMs: 0.04,
          lowLatencyRebuildMeansMs: [22.9, 22.88, 22.92],
          lowLatencyBetweenRebuildRangeMs: 0.04,
          lowLatencyBetweenRebuildStdDevMs: 0.016,
          maxBetweenRebuildRangeMs: 0.1,
        },
        betweenProfileDifference: {
          absoluteDiffMs: -35.1,
          absMagnitudeMs: 35.1,
          percentDiff: -60.52,
          medianDiffMs: -35.1,
          interCycleDiffRangeMs: 0.03,
          interCycleDiffStdDevMs: 0.012,
          consistentDirectionAcrossCycles: true,
        },
      },
      captureIndependenceAudit: {
        allTrialIdsUnique: true,
        totalRecordedTrials: 2,
        distinctTrialIds: 2,
        monotonicallyIncreasingFramesPerContext: true,
        identicalRoundTripMsAcrossTrials: false,
        explanation: 'Todas las tomas tienen trialId único y frames emitStartFrame crecientes.',
      },
      integrity: {
        passed: true,
        initialProfileRestored: true,
        finalProfile: 'balanced',
        finalAudioContextLogicalId: 'main-ctx-#7',
        finalAudioContextState: 'running',
        sharedStreamLive: true,
        sharedStreamId: 'shared-stream-audiobox',
        unexpectedStreamsCount: 0,
        testerConsumersRemaining: 0,
        temporaryNodesDisconnected: true,
        transportStop: true,
        monitorsOff: true,
        auxLoopbackOff: true,
        sampleRatePreserved: true,
        noPendingRebuilds: true,
        checks: [
          { id: 'restore', label: 'Perfil inicial restaurado', passed: true, detail: 'balanced' },
        ],
      },
      warnings: [],
      errors: [],
    };

    const runSpy = vi.fn(async () => fakeTestGReport);
    const testGRunnerFactory = () =>
      ({
        run: runSpy,
        abort: vi.fn(),
        isActive: () => false,
      }) as unknown as ControlledProfileComparisonRunner;

    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({ performanceProfile: 'balanced' }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        testGRunnerFactory,
      })
    );

    // Must NOT auto-run Test G on mount
    expect(runSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId('test-g-report-section')).toBeNull();
    // Existing A-F validator button remains intact
    expect(screen.getByTestId('auto-validator-start-btn')).toBeTruthy();

    fireEvent.click(screen.getByTestId('test-g-start-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('test-g-report-section')).toBeTruthy();
    });

    expect(runSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('test-g-verdict-badge').textContent).toContain('LOW_LATENCY_MEJORA');
    expect(screen.getByTestId('test-g-loopback-diag').textContent).toContain('DIAGNÓSTICO DE SEÑAL DE LOOPBACK');
    expect(screen.getByTestId('test-g-diag-signal-received').textContent).toContain('Sí');
    expect(screen.getByTestId('test-g-diag-clipping').textContent).toContain('No');
    expect(screen.getByTestId('test-g-balanced-mean').textContent).toContain('58.00 ms');
    expect(screen.getByTestId('test-g-lowlatency-mean').textContent).toContain('22.90 ms');
    expect(screen.getByTestId('test-g-profile-diff').textContent).toContain('-35.100 ms');
    expect(screen.getByTestId('test-g-cycles-table').textContent).toContain('L → B');

    // Expand per-trial audit table
    expect(screen.queryByTestId('test-g-trials-table')).toBeNull();
    fireEvent.click(screen.getByTestId('test-g-toggle-trials-btn'));
    expect(screen.getByTestId('test-g-trials-table').textContent).toContain('interactive');
    expect(screen.getByTestId('test-g-trials-table').textContent).toContain('22.900');

    // Copy summary button
    fireEvent.click(screen.getByTestId('test-g-copy-summary-btn'));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
    expect(writeTextMock.mock.calls[0][0]).toContain('Veredicto: LOW_LATENCY_MEJORA');
    expect(writeTextMock.mock.calls[0][0]).toContain('Reconstrucciones=6');
  });

  it('Prueba G: permite cancelar desde la interfaz mientras está en curso', async () => {
    const abortSpy = vi.fn();
    let resolveRun!: (report: ControlledProfileComparisonReport) => void;

    const testGRunnerFactory = () =>
      ({
        run: vi.fn(
          async (_ctrl, opts) =>
            new Promise((resolve) => {
              opts.onProgress?.({
                phase: 'measuring-block',
                phaseLabel: 'Midiendo Ciclo 1 Bloque C1-L1 (LOW LATENCY)',
                cycleIndex: 1,
                totalCycles: 3,
                blockIndex: 2,
                totalBlocks: 7,
                activeProfile: 'low-latency',
                trialIndex: 2,
                totalTrials: 5,
                audioContextLogicalId: 'main-ctx-#2',
                latencyHintPassedToConstructor: 'interactive',
                streamId: 'shared-stream-audiobox',
                streamLive: true,
                elapsedMs: 1200,
                recentTrials: [],
                warnings: [],
              });
              resolveRun = resolve;
            })
        ),
        abort: () => {
          abortSpy();
          resolveRun({
            runId: 'test-g-cancelled',
            title: 'G. COMPARACIÓN FÍSICA CONTROLADA DE PERFILES',
            startedAtIso: '2026-12-17T10:00:00.000Z',
            completedAtIso: '2026-12-17T10:00:02.000Z',
            durationMs: 2000,
            verdict: 'ABORTADO',
            conclusionHeadline: 'Comparación cancelada por el usuario',
            conclusionDetail: 'Motor restaurado.',
            limitationDetected: false,
            limitationReason: null,
            abortedByUser: true,
            abortReason: 'Cancelado desde UI',
            hardwareContext: {
              inputDeviceId: 'audiobox-go-in',
              inputDeviceLabel: 'PreSonus AudioBox GO',
              outputDeviceId: 'audiobox-go-out',
              outputDeviceLabel: 'AudioBox Out',
              audioBoxDetected: true,
              initialProfile: 'balanced',
              initialAudioContextLogicalId: 'main-ctx-#1',
              sampleRateHz: 48000,
              audioBackend: 'audioworklet',
              sharedStreamId: 'shared-stream-audiobox',
              streamAcquisitionMode: 'shared-engine-stream',
              calibratedGain: 0.12,
              totalRebuildsExecuted: 1,
              distinctAudioContextIds: ['main-ctx-#1', 'main-ctx-#2'],
              distinctStreamIds: ['shared-stream-audiobox'],
              sharedStreamPreservedAcrossAllRebuilds: true,
              extraStreamsOpenedDuringTest: 0,
            },
            calibrationDiagnostic: {
              status: 'APROBADA',
              signalReceived: true,
              signalRms: 0.1,
              signalActiveRms: 0.25,
              noiseFloorRms: 0.0004,
              noiseFloorPeak: 0.0014,
              peak: 0.4,
              truePeak: 0.402,
              minLevel: -0.4,
              maxLevel: 0.4,
              snrDb: 47.9,
              activeSnrDb: 55.9,
              requiredMinSnrDb: 6.0,
              requiredMinPeakVsNoise: 0.008,
              requiredMinCorrelation: 0.55,
              requestedGain: 0.12,
              appliedGain: 0.12,
              validSampleCount: 17280,
              discardedSamples: 24000,
              actualCaptureSampleRate: 48000,
              inputChannelUsed: 'ch 1 (PreSonus AudioBox GO)',
              generatedSignalState: 'chirp-emitted(45ms@gain=0.120,chOut=1)',
              physicalOutputState: 'AudioBox Out · Main Out 1/L · sink=audiobox-go-out (aplicado)',
              correlation: 0.99,
              clipped: false,
              rejectionReason: null,
              suspectedCauseCategory: 'none',
              suggestedSafeGain: null,
              actionableChecklist: [],
              routingVerification: {
                generatorOutputChannel: 1,
                generatorOutputLabel: 'Main Out 1/L (ch 1)',
                outputDeviceId: 'audiobox-go-out',
                outputDeviceLabel: 'AudioBox Out',
                effectiveSinkId: 'audiobox-go-out',
                outputSinkApplied: true,
                usingDefaultSystemOutput: false,
                captureInputChannel: 1,
                captureInputLabel: 'Entrada 1 Mic/Line (ch 1)',
                inputDeviceId: 'audiobox-go-in',
                inputDeviceLabel: 'PreSonus AudioBox GO',
                sharedStreamId: 'shared-stream-audiobox',
                sharedStreamMatchesSelectedInput: true,
                inputChannelCount: 2,
                hadInputSignalBus: true,
                trackSampleRate: 48000,
                contextSampleRate: 48000,
                digitalVsAnalogNote: 'Control digital.',
                verified: true,
                warnings: [],
              },
              attempts: [],
            },
            blocks: [],
            trials: [],
            profileStats: {
              balanced: {
                profile: 'balanced',
                expectedLatencyHint: 'balanced',
                blockCount: 1,
                validTrialCount: 5,
                totalTrialCount: 5,
                meanMs: 58.0,
                medianMs: 58.0,
                minMs: 57.9,
                maxMs: 58.1,
                stdDevMs: 0.08,
                rangeMs: 0.2,
                blockMeansMs: [58.0],
                baseLatencyValuesMs: [10],
                outputLatencyValuesMs: [40],
              },
              lowLatency: {
                profile: 'low-latency',
                expectedLatencyHint: 'interactive',
                blockCount: 0,
                validTrialCount: 0,
                totalTrialCount: 0,
                meanMs: null,
                medianMs: null,
                minMs: null,
                maxMs: null,
                stdDevMs: null,
                rangeMs: null,
                blockMeansMs: [],
                baseLatencyValuesMs: [],
                outputLatencyValuesMs: [],
              },
            },
            cycles: [],
            varianceDecomposition: {
              withinCycleVariability: {
                balancedMeanWithinStdDevMs: 0.08,
                balancedMaxWithinRangeMs: 0.2,
                lowLatencyMeanWithinStdDevMs: null,
                lowLatencyMaxWithinRangeMs: null,
                pooledWithinBlockStdDevMs: 0.08,
                maxWithinBlockRangeMs: 0.2,
              },
              betweenRebuildVariability: {
                balancedRebuildMeansMs: [58.0],
                balancedBetweenRebuildRangeMs: null,
                balancedBetweenRebuildStdDevMs: null,
                lowLatencyRebuildMeansMs: [],
                lowLatencyBetweenRebuildRangeMs: null,
                lowLatencyBetweenRebuildStdDevMs: null,
                maxBetweenRebuildRangeMs: null,
              },
              betweenProfileDifference: {
                absoluteDiffMs: null,
                absMagnitudeMs: null,
                percentDiff: null,
                medianDiffMs: null,
                interCycleDiffRangeMs: null,
                interCycleDiffStdDevMs: null,
                consistentDirectionAcrossCycles: false,
              },
            },
            captureIndependenceAudit: {
              allTrialIdsUnique: true,
              totalRecordedTrials: 0,
              distinctTrialIds: 0,
              monotonicallyIncreasingFramesPerContext: true,
              identicalRoundTripMsAcrossTrials: false,
              explanation: 'Cancelado.',
            },
            integrity: {
              passed: true,
              initialProfileRestored: true,
              finalProfile: 'balanced',
              finalAudioContextLogicalId: 'main-ctx-#3',
              finalAudioContextState: 'running',
              sharedStreamLive: true,
              sharedStreamId: 'shared-stream-audiobox',
              unexpectedStreamsCount: 0,
              testerConsumersRemaining: 0,
              temporaryNodesDisconnected: true,
              transportStop: true,
              monitorsOff: true,
              auxLoopbackOff: true,
              sampleRatePreserved: true,
              noPendingRebuilds: true,
              checks: [
                { id: 'restore', label: 'Perfil inicial restaurado', passed: true, detail: 'balanced' },
              ],
            },
            warnings: [],
            errors: [],
          });
        },
        isActive: () => true,
      }) as unknown as ControlledProfileComparisonRunner;

    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({ performanceProfile: 'balanced' }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        testGRunnerFactory,
      })
    );

    fireEvent.click(screen.getByTestId('test-g-start-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('test-g-live-status')).toBeTruthy();
      expect(screen.getByTestId('test-g-cancel-btn')).toBeTruthy();
    });
    expect(screen.getByTestId('test-g-live-status').textContent).toContain('interactive');

    fireEvent.click(screen.getByTestId('test-g-cancel-btn'));
    expect(abortSpy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByTestId('test-g-report-section')).toBeTruthy();
    });
    expect(screen.getByTestId('test-g-verdict-badge').textContent).toContain('ABORTADO');
  });

  it('Prueba G: muestra DIAGNÓSTICO DE SEÑAL DE LOOPBACK detallado cuando la calibración falla', async () => {
    const failedCalReport: ControlledProfileComparisonReport = {
      runId: 'test-g-cal-fail',
      title: 'G. COMPARACIÓN FÍSICA CONTROLADA DE PERFILES (BALANCED vs LOW LATENCY)',
      startedAtIso: '2026-12-17T10:00:00.000Z',
      completedAtIso: '2026-12-17T10:00:02.000Z',
      durationMs: 2000,
      verdict: 'INVÁLIDO',
      conclusionHeadline: 'Calibración física rechazada antes de iniciar los ciclos comparativos',
      conclusionDetail: 'No se detectó retorno físico válido en Entrada 1 desde Main Out 1/L (SNR activa -2.1 dB < 6.0 dB).',
      limitationDetected: false,
      limitationReason: null,
      abortedByUser: false,
      abortReason: null,
      hardwareContext: {
        inputDeviceId: 'audiobox-go-in',
        inputDeviceLabel: 'PreSonus AudioBox GO (2×2)',
        outputDeviceId: 'audiobox-go-out',
        outputDeviceLabel: 'Speakers (PreSonus AudioBox GO)',
        audioBoxDetected: true,
        initialProfile: 'balanced',
        initialAudioContextLogicalId: 'main-ctx-#1',
        sampleRateHz: 48000,
        audioBackend: 'audioworklet',
        sharedStreamId: 'shared-stream-audiobox',
        streamAcquisitionMode: 'shared-engine-stream',
        calibratedGain: null,
        totalRebuildsExecuted: 0,
        distinctAudioContextIds: ['main-ctx-#1'],
        distinctStreamIds: ['shared-stream-audiobox'],
        sharedStreamPreservedAcrossAllRebuilds: true,
        extraStreamsOpenedDuringTest: 0,
      },
      calibrationDiagnostic: {
        status: 'RECHAZADA',
        signalReceived: false,
        signalRms: 0.0021,
        signalActiveRms: 0.0024,
        noiseFloorRms: 0.0031,
        noiseFloorPeak: 0.0112,
        peak: 0.0072,
        truePeak: 0.0075,
        minLevel: -0.0071,
        maxLevel: 0.0072,
        snrDb: -3.38,
        activeSnrDb: -2.22,
        requiredMinSnrDb: 6.0,
        requiredMinPeakVsNoise: 0.0202,
        requiredMinCorrelation: 0.55,
        requestedGain: 0.5,
        appliedGain: 0.5,
        validSampleCount: 17280,
        discardedSamples: 24000,
        actualCaptureSampleRate: 48000,
        inputChannelUsed: 'ch 1 (PreSonus AudioBox GO (2×2))',
        generatedSignalState: 'chirp-emitted(45ms@gain=0.500,chOut=1)',
        physicalOutputState: 'Speakers (PreSonus AudioBox GO) · Main Out 1/L · sink=audiobox-go-out (aplicado)',
        correlation: 0.142,
        clipped: false,
        rejectionReason: 'No se detectó retorno físico válido en Entrada 1 desde Main Out 1/L.',
        suspectedCauseCategory: 'no-return-or-routing',
        suggestedSafeGain: null,
        actionableChecklist: [
          'Verificá el cable físico TRS/TS entre Main Out 1/L y Entrada 1.',
          'Confirmá la perilla Mixer en Playback y ganancia de Entrada 1 abierta.',
        ],
        routingVerification: {
          generatorOutputChannel: 1,
          generatorOutputLabel: 'Main Out 1/L (ch 1)',
          outputDeviceId: 'audiobox-go-out',
          outputDeviceLabel: 'Speakers (PreSonus AudioBox GO)',
          effectiveSinkId: 'audiobox-go-out',
          outputSinkApplied: true,
          usingDefaultSystemOutput: false,
          captureInputChannel: 1,
          captureInputLabel: 'Entrada 1 Mic/Line (ch 1)',
          inputDeviceId: 'audiobox-go-in',
          inputDeviceLabel: 'PreSonus AudioBox GO (2×2)',
          sharedStreamId: 'shared-stream-audiobox',
          sharedStreamMatchesSelectedInput: true,
          inputChannelCount: 2,
          hadInputSignalBus: true,
          trackSampleRate: 48000,
          contextSampleRate: 48000,
          digitalVsAnalogNote: 'Control digital.',
          verified: true,
          warnings: [],
        },
        attempts: [
          {
            attemptIndex: 1,
            requestedGain: 0.12,
            appliedGain: 0.12,
            valid: false,
            invalidReason: 'no-signal',
            invalidDetail: 'Ausencia de señal de retorno.',
            signalRms: 0.0021,
            signalActiveRms: 0.0024,
            noiseFloorRms: 0.0031,
            noiseFloorPeak: 0.0112,
            peak: 0.006,
            truePeak: 0.0062,
            minLevel: -0.006,
            maxLevel: 0.006,
            snrDb: -3.3,
            activeSnrDb: -2.2,
            requiredMinSnrDb: 6.0,
            requiredPeakRatioVsNoise: 1.8,
            requiredMinCorrelation: 0.55,
            validSampleCount: 17280,
            discardedSamples: 24000,
            captureSampleRate: 48000,
            inputChannelIndex: 0,
            inputChannelCount: 2,
            outputChannelIndex: 0,
            generatedSignalState: 'chirp-emitted(45ms@gain=0.120,chOut=1)',
            physicalOutputState: 'Speakers (PreSonus AudioBox GO)',
            correlation: 0.12,
            secondaryPeakCorrelation: 0.09,
            peakToSecondaryMargin: 0.03,
            clipped: false,
            rejectionReason: 'Ausencia de señal de retorno.',
          },
        ],
      },
      blocks: [],
      trials: [],
      profileStats: {
        balanced: {
          profile: 'balanced',
          expectedLatencyHint: 'balanced',
          blockCount: 0,
          validTrialCount: 0,
          totalTrialCount: 0,
          meanMs: null,
          medianMs: null,
          minMs: null,
          maxMs: null,
          stdDevMs: null,
          rangeMs: null,
          blockMeansMs: [],
          baseLatencyValuesMs: [],
          outputLatencyValuesMs: [],
        },
        lowLatency: {
          profile: 'low-latency',
          expectedLatencyHint: 'interactive',
          blockCount: 0,
          validTrialCount: 0,
          totalTrialCount: 0,
          meanMs: null,
          medianMs: null,
          minMs: null,
          maxMs: null,
          stdDevMs: null,
          rangeMs: null,
          blockMeansMs: [],
          baseLatencyValuesMs: [],
          outputLatencyValuesMs: [],
        },
      },
      cycles: [],
      varianceDecomposition: {
        withinCycleVariability: {
          balancedMeanWithinStdDevMs: null,
          balancedMaxWithinRangeMs: null,
          lowLatencyMeanWithinStdDevMs: null,
          lowLatencyMaxWithinRangeMs: null,
          pooledWithinBlockStdDevMs: null,
          maxWithinBlockRangeMs: null,
        },
        betweenRebuildVariability: {
          balancedRebuildMeansMs: [],
          balancedBetweenRebuildRangeMs: null,
          balancedBetweenRebuildStdDevMs: null,
          lowLatencyRebuildMeansMs: [],
          lowLatencyBetweenRebuildRangeMs: null,
          lowLatencyBetweenRebuildStdDevMs: null,
          maxBetweenRebuildRangeMs: null,
        },
        betweenProfileDifference: {
          absoluteDiffMs: null,
          absMagnitudeMs: null,
          percentDiff: null,
          medianDiffMs: null,
          interCycleDiffRangeMs: null,
          interCycleDiffStdDevMs: null,
          consistentDirectionAcrossCycles: false,
        },
      },
      captureIndependenceAudit: {
        allTrialIdsUnique: true,
        totalRecordedTrials: 0,
        distinctTrialIds: 0,
        monotonicallyIncreasingFramesPerContext: true,
        identicalRoundTripMsAcrossTrials: false,
        explanation: 'Sin tomas.',
      },
      integrity: {
        passed: true,
        initialProfileRestored: true,
        finalProfile: 'balanced',
        finalAudioContextLogicalId: 'main-ctx-#1',
        finalAudioContextState: 'running',
        sharedStreamLive: true,
        sharedStreamId: 'shared-stream-audiobox',
        unexpectedStreamsCount: 0,
        testerConsumersRemaining: 0,
        temporaryNodesDisconnected: true,
        transportStop: true,
        monitorsOff: true,
        auxLoopbackOff: true,
        sampleRatePreserved: true,
        noPendingRebuilds: true,
        checks: [{ id: 'restore', label: 'Perfil inicial restaurado', passed: true, detail: 'balanced' }],
      },
      warnings: [],
      errors: ['No se detectó retorno físico válido en Entrada 1 desde Main Out 1/L.'],
    };

    const testGRunnerFactory = () =>
      ({
        run: vi.fn(async () => failedCalReport),
        abort: vi.fn(),
        isActive: () => false,
      }) as unknown as ControlledProfileComparisonRunner;

    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({ performanceProfile: 'balanced' }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        testGRunnerFactory,
      })
    );

    fireEvent.click(screen.getByTestId('test-g-start-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('test-g-loopback-diag')).toBeTruthy();
    });

    expect(screen.getByTestId('test-g-verdict-badge').textContent).toContain('INVÁLIDO');
    expect(screen.getByTestId('test-g-diag-status').textContent).toContain('RECHAZADA');
    expect(screen.getByTestId('test-g-diag-signal-received').textContent).toContain('No');
    expect(screen.getByTestId('test-g-diag-snr').textContent).toContain('-2.22 dB');
    expect(screen.getByTestId('test-g-diag-snr').textContent).toContain('6.0 dB');
    expect(screen.getByTestId('test-g-diag-rejection-reason').textContent).toContain(
      'No se detectó retorno físico válido'
    );
    expect(screen.getByTestId('test-g-diag-checklist').textContent).toContain('Main Out 1/L');
    expect(screen.getByTestId('test-g-diag-attempts-table')).toBeTruthy();
  });
});

