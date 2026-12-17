import type {
  AudioContextConstructorOptionsRecord,
  ConnectionDiagnosticsSnapshot,
} from '../engine/AudioEngine';
import {
  resolvePerformanceProfile,
  type PerformanceProfileId,
} from '../engine/PerformanceProfile';
import type { HardwareValidationController } from './HardwareStabilityValidator';
import {
  getLogicalAudioContextId,
  PhysicalLoopbackLatencyTester,
  SharedStreamConsentRequiredError,
  type BoundLoopbackSessionHandle,
  type PhysicalLoopbackReport,
} from './PhysicalLoopbackLatencyTester';
import type { PhysicalLoopbackTrialResult } from './PhysicalLoopbackSignal';
import {
  isMediaStreamLive,
  type SharedMediaStreamAcquisitionMode,
} from './SharedMediaStreamManager';

export type ComparisonTargetProfile = 'balanced' | 'low-latency';

export type ControlledComparisonPhaseId =
  | 'preparing'
  | 'safety-calibration'
  | 'rebuilding-context'
  | 'stabilizing'
  | 'measuring-block'
  | 'restoring'
  | 'integrity-check'
  | 'completed'
  | 'limitation'
  | 'aborted'
  | 'failed';

export type ControlledComparisonVerdict =
  | 'LOW_LATENCY_MEJORA'
  | 'BALANCED_MENOR_RTL'
  | 'INCONCLUSO'
  | 'LIMITACIÓN'
  | 'INVÁLIDO'
  | 'ABORTADO';

export interface ControlledProfileTrialRecord {
  trialId: string;
  cycleIndex: number;
  blockId: string;
  trialIndex: number;
  timestampIso: string;
  audioContextLogicalId: string;
  streamId: string | null;
  requestedProfile: ComparisonTargetProfile;
  latencyHintPassedToConstructor: AudioContextLatencyCategory | null;
  appliedLatencyHint: AudioContextLatencyCategory | null;
  usedConstructorFallbackWithoutOptions: boolean;
  baseLatencyMs: number | null;
  outputLatencyMs: number | null;
  outputLatencySource: 'outputLatency' | 'getOutputTimestamp-fallback' | 'unavailable';
  contextSampleRate: number;
  trackSampleRate: number | null;
  correlation: number;
  peakPosition: {
    integerLagSamples: number;
    fractionalLagSamples: number;
  };
  roundTripSamples: number;
  roundTripMs: number;
  emitStartFrame: number | null;
  capturePeak: number;
  captureRms: number;
  valid: boolean;
  invalidReason: string | null;
  invalidDetail: string | null;
}

export interface ControlledProfileBlockRecord {
  blockId: string;
  cycleIndex: number;
  orderInCycle: number;
  cycleOrderLabel: 'B → L' | 'L → B';
  isReturnReproducibilityCheck: boolean;
  profile: ComparisonTargetProfile;
  expectedLatencyHint: AudioContextLatencyCategory;
  constructorLatencyHintVerified: boolean;
  latencyHintPassedToConstructor: AudioContextLatencyCategory | null;
  appliedLatencyHint: AudioContextLatencyCategory | null;
  usedConstructorFallbackWithoutOptions: boolean;
  rebuiltBeforeBlock: boolean;
  previousAudioContextLogicalId: string | null;
  audioContextLogicalId: string;
  audioContextState: AudioContextState | string;
  audioBackend: string;
  streamId: string | null;
  streamPreservedAcrossRebuild: boolean;
  trackReadyState: string;
  contextSampleRate: number;
  trackSampleRate: number | null;
  baseLatencyMs: number | null;
  outputLatencyMs: number | null;
  outputLatencySource: 'outputLatency' | 'getOutputTimestamp-fallback' | 'unavailable';
  stabilizationRequestedMs: number;
  stabilizationDiscardedSamples: number;
  stabilizationConfirmed: boolean;
  validTrialCount: number;
  requestedTrialCount: number;
  meanRtlMs: number | null;
  medianRtlMs: number | null;
  minRtlMs: number | null;
  maxRtlMs: number | null;
  stdDevRtlMs: number | null;
  rangeRtlMs: number | null;
  trials: ControlledProfileTrialRecord[];
  warnings: string[];
  error: string | null;
}

export interface ProfileAggregateStats {
  profile: ComparisonTargetProfile;
  expectedLatencyHint: AudioContextLatencyCategory;
  blockCount: number;
  validTrialCount: number;
  totalTrialCount: number;
  meanMs: number | null;
  medianMs: number | null;
  minMs: number | null;
  maxMs: number | null;
  stdDevMs: number | null;
  rangeMs: number | null;
  blockMeansMs: number[];
  baseLatencyValuesMs: number[];
  outputLatencyValuesMs: number[];
}

export interface CycleComparisonRecord {
  cycleIndex: number;
  orderLabel: 'B → L' | 'L → B';
  balancedBlockId: string;
  lowLatencyBlockId: string;
  returnBalancedBlockId?: string | null;
  balancedMeanMs: number | null;
  lowLatencyMeanMs: number | null;
  returnBalancedMeanMs?: number | null;
  /** lowLatencyMeanMs - balancedMeanMs (negative = LOW LATENCY reduced RTL). */
  diffMs: number | null;
  percentDiff: number | null;
  returnReproducibilityDiffMs: number | null;
}

export interface VarianceDecomposition {
  withinCycleVariability: {
    balancedMeanWithinStdDevMs: number | null;
    balancedMaxWithinRangeMs: number | null;
    lowLatencyMeanWithinStdDevMs: number | null;
    lowLatencyMaxWithinRangeMs: number | null;
    pooledWithinBlockStdDevMs: number | null;
    maxWithinBlockRangeMs: number | null;
  };
  betweenRebuildVariability: {
    balancedRebuildMeansMs: number[];
    balancedBetweenRebuildRangeMs: number | null;
    balancedBetweenRebuildStdDevMs: number | null;
    lowLatencyRebuildMeansMs: number[];
    lowLatencyBetweenRebuildRangeMs: number | null;
    lowLatencyBetweenRebuildStdDevMs: number | null;
    maxBetweenRebuildRangeMs: number | null;
  };
  betweenProfileDifference: {
    /** lowLatency.meanMs - balanced.meanMs */
    absoluteDiffMs: number | null;
    absMagnitudeMs: number | null;
    /** ((lowLatency.meanMs - balanced.meanMs) / balanced.meanMs) * 100 */
    percentDiff: number | null;
    medianDiffMs: number | null;
    interCycleDiffRangeMs: number | null;
    interCycleDiffStdDevMs: number | null;
    consistentDirectionAcrossCycles: boolean;
  };
}

export interface ControlledComparisonIntegrityResult {
  passed: boolean;
  initialProfileRestored: boolean;
  finalProfile: PerformanceProfileId;
  finalAudioContextLogicalId: string;
  finalAudioContextState: AudioContextState | 'uninitialized';
  sharedStreamLive: boolean;
  sharedStreamId: string | null;
  unexpectedStreamsCount: number;
  testerConsumersRemaining: number;
  temporaryNodesDisconnected: boolean;
  transportStop: boolean;
  monitorsOff: boolean;
  auxLoopbackOff: boolean;
  sampleRatePreserved: boolean;
  noPendingRebuilds: boolean;
  checks: Array<{ id: string; label: string; passed: boolean; detail: string }>;
}

export interface ControlledComparisonProgress {
  phase: ControlledComparisonPhaseId;
  phaseLabel: string;
  cycleIndex: number;
  totalCycles: number;
  blockIndex: number;
  totalBlocks: number;
  activeProfile: ComparisonTargetProfile | null;
  trialIndex: number;
  totalTrials: number;
  audioContextLogicalId: string;
  latencyHintPassedToConstructor: AudioContextLatencyCategory | null;
  streamId: string | null;
  streamLive: boolean;
  elapsedMs: number;
  recentTrials: ControlledProfileTrialRecord[];
  warnings: string[];
}

export type CalibrationSuspectedCause =
  | 'none'
  | 'no-return-or-routing'
  | 'weak-signal-needs-safe-gain'
  | 'excessive-background-noise'
  | 'input-clipping'
  | 'feedback-or-mix-knob'
  | 'output-sink-default'
  | 'precondition-or-stream';

export interface CalibrationAttemptRecord {
  attemptIndex: number;
  requestedGain: number;
  appliedGain: number;
  valid: boolean;
  invalidReason: string | null;
  invalidDetail: string | null;
  signalRms: number;
  signalActiveRms: number | null;
  noiseFloorRms: number;
  noiseFloorPeak: number;
  peak: number;
  truePeak: number | null;
  minLevel: number | null;
  maxLevel: number | null;
  snrDb: number | null;
  activeSnrDb: number | null;
  requiredMinSnrDb: number;
  requiredPeakRatioVsNoise: number;
  requiredMinCorrelation: number;
  validSampleCount: number;
  discardedSamples: number;
  captureSampleRate: number;
  inputChannelIndex: number;
  inputChannelCount: number | null;
  outputChannelIndex: number;
  generatedSignalState: string;
  physicalOutputState: string;
  correlation: number;
  secondaryPeakCorrelation: number;
  peakToSecondaryMargin: number;
  clipped: boolean;
  rejectionReason: string | null;
}

export interface CalibrationRoutingVerification {
  generatorOutputChannel: number;
  generatorOutputLabel: string;
  outputDeviceId: string;
  outputDeviceLabel: string;
  effectiveSinkId: string;
  outputSinkApplied: boolean;
  usingDefaultSystemOutput: boolean;
  captureInputChannel: number;
  captureInputLabel: string;
  inputDeviceId: string;
  inputDeviceLabel: string;
  sharedStreamId: string | null;
  sharedStreamMatchesSelectedInput: boolean;
  inputChannelCount: number | null;
  hadInputSignalBus: boolean;
  trackSampleRate: number | null;
  contextSampleRate: number;
  digitalVsAnalogNote: string;
  verified: boolean;
  warnings: string[];
}

export interface CalibrationDiagnosticReport {
  status: 'APROBADA' | 'RECHAZADA' | 'NO_EJECUTADA';
  signalReceived: boolean;
  signalRms: number | null;
  signalActiveRms: number | null;
  noiseFloorRms: number | null;
  noiseFloorPeak: number | null;
  peak: number | null;
  truePeak: number | null;
  minLevel: number | null;
  maxLevel: number | null;
  snrDb: number | null;
  activeSnrDb: number | null;
  requiredMinSnrDb: number;
  requiredMinPeakVsNoise: number | null;
  requiredMinCorrelation: number;
  requestedGain: number | null;
  appliedGain: number | null;
  validSampleCount: number;
  discardedSamples: number;
  actualCaptureSampleRate: number | null;
  inputChannelUsed: string;
  generatedSignalState: string;
  physicalOutputState: string;
  correlation: number | null;
  clipped: boolean;
  rejectionReason: string | null;
  suspectedCauseCategory: CalibrationSuspectedCause;
  suggestedSafeGain: number | null;
  actionableChecklist: string[];
  routingVerification: CalibrationRoutingVerification;
  attempts: CalibrationAttemptRecord[];
}

export interface ControlledProfileComparisonReport {
  runId: string;
  title: string;
  startedAtIso: string;
  completedAtIso: string;
  durationMs: number;
  verdict: ControlledComparisonVerdict;
  conclusionHeadline: string;
  conclusionDetail: string;
  limitationDetected: boolean;
  limitationReason: string | null;
  abortedByUser: boolean;
  abortReason: string | null;
  hardwareContext: {
    inputDeviceId: string;
    inputDeviceLabel: string;
    outputDeviceId: string;
    outputDeviceLabel: string;
    audioBoxDetected: boolean;
    initialProfile: PerformanceProfileId;
    initialAudioContextLogicalId: string;
    sampleRateHz: number;
    audioBackend: string;
    sharedStreamId: string | null;
    streamAcquisitionMode: SharedMediaStreamAcquisitionMode | 'unacquired';
    calibratedGain: number | null;
    totalRebuildsExecuted: number;
    distinctAudioContextIds: string[];
    distinctStreamIds: string[];
    sharedStreamPreservedAcrossAllRebuilds: boolean;
    extraStreamsOpenedDuringTest: number;
  };
  calibrationDiagnostic: CalibrationDiagnosticReport;
  blocks: ControlledProfileBlockRecord[];
  trials: ControlledProfileTrialRecord[];
  profileStats: {
    balanced: ProfileAggregateStats;
    lowLatency: ProfileAggregateStats;
  };
  cycles: CycleComparisonRecord[];
  varianceDecomposition: VarianceDecomposition;
  captureIndependenceAudit: {
    allTrialIdsUnique: boolean;
    totalRecordedTrials: number;
    distinctTrialIds: number;
    monotonicallyIncreasingFramesPerContext: boolean;
    identicalRoundTripMsAcrossTrials: boolean;
    explanation: string;
  };
  integrity: ControlledComparisonIntegrityResult;
  warnings: string[];
  errors: string[];
}

export interface ControlledProfileComparisonOptions {
  inputDeviceId?: string;
  inputChannelIndex?: number;
  outputChannelIndex?: number;
  requireAudioBoxGo?: boolean;
  cycleCount?: number;
  trialsPerBlock?: number;
  stabilizationWindowMs?: number;
  interTrialPauseMs?: number;
  interBlockPauseMs?: number;
  initialProbeGain?: number;
  probeDurationMs?: number;
  captureWindowMs?: number;
  testerFactory?: () => PhysicalLoopbackLatencyTester;
  createWorkletNode?: (
    ctx: AudioContext,
    name: string,
    options?: AudioWorkletNodeOptions
  ) => AudioWorkletNode;
  mediaDevices?: Pick<MediaDevices, 'getUserMedia'>;
  workletModuleUrl?: string;
  onProgress?: (progress: ControlledComparisonProgress) => void;
}

const MIN_GAIN = 0.06;
const MAX_GAIN = 0.50;

function clampCalGain(g: number): number {
  return Math.max(MIN_GAIN, Math.min(MAX_GAIN, Number(g.toFixed(3))));
}

function computeStatsFromValues(values: readonly number[]): {
  mean: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
  stdDev: number | null;
  range: number | null;
} {
  const valid = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) {
    return {
      mean: null,
      median: null,
      min: null,
      max: null,
      stdDev: null,
      range: null,
    };
  }
  const sorted = [...valid].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / sorted.length;
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const variance = sorted.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / sorted.length;
  return {
    mean,
    median,
    min,
    max,
    stdDev: Math.sqrt(variance),
    range: max - min,
  };
}

function pickSelectedInput(
  diag: ConnectionDiagnosticsSnapshot,
  requestedDeviceId?: string
): { deviceId: string; label: string; isAudioBox: boolean } {
  const physicalInputs = diag.detectedInputs.filter((d) => !d.isVirtual);
  if (requestedDeviceId) {
    const matched = physicalInputs.find((d) => d.deviceId === requestedDeviceId);
    if (matched) {
      return {
        deviceId: matched.deviceId,
        label: matched.profileName ?? matched.label,
        isAudioBox: /audiobox|presonus/i.test(`${matched.label} ${matched.profileName ?? ''}`),
      };
    }
  }
  const audioBox = physicalInputs.find(
    (d) => d.deviceId !== 'default' && /audiobox|presonus/i.test(`${d.label} ${d.profileName ?? ''}`)
  );
  if (audioBox) {
    return {
      deviceId: audioBox.deviceId,
      label: audioBox.profileName ?? audioBox.label,
      isAudioBox: true,
    };
  }
  const fallback = physicalInputs.find((d) => d.deviceId !== 'default') ?? physicalInputs[0];
  return {
    deviceId: requestedDeviceId ?? fallback?.deviceId ?? 'default',
    label: fallback ? fallback.profileName ?? fallback.label : 'Sin entrada detectada',
    isAudioBox: Boolean(
      fallback && /audiobox|presonus/i.test(`${fallback.label} ${fallback.profileName ?? ''}`)
    ),
  };
}

function summarizeProfileAggregate(
  profile: ComparisonTargetProfile,
  blocks: readonly ControlledProfileBlockRecord[]
): ProfileAggregateStats {
  const matchingBlocks = blocks.filter((b) => b.profile === profile);
  const allTrials = matchingBlocks.flatMap((b) => b.trials);
  const validValues = allTrials
    .filter((t) => t.valid && Number.isFinite(t.roundTripMs))
    .map((t) => t.roundTripMs);
  const stats = computeStatsFromValues(validValues);
  const blockMeansMs = matchingBlocks
    .map((b) => b.meanRtlMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const baseLatencyValuesMs = matchingBlocks
    .map((b) => b.baseLatencyMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const outputLatencyValuesMs = matchingBlocks
    .map((b) => b.outputLatencyMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  return {
    profile,
    expectedLatencyHint: resolvePerformanceProfile(profile).audioContextLatencyHint,
    blockCount: matchingBlocks.length,
    validTrialCount: validValues.length,
    totalTrialCount: allTrials.length,
    meanMs: stats.mean,
    medianMs: stats.median,
    minMs: stats.min,
    maxMs: stats.max,
    stdDevMs: stats.stdDev,
    rangeMs: stats.range,
    blockMeansMs,
    baseLatencyValuesMs,
    outputLatencyValuesMs,
  };
}

function buildVarianceDecomposition(args: {
  blocks: readonly ControlledProfileBlockRecord[];
  cycles: readonly CycleComparisonRecord[];
  balancedStats: ProfileAggregateStats;
  lowLatencyStats: ProfileAggregateStats;
}): VarianceDecomposition {
  const balancedBlocks = args.blocks.filter((b) => b.profile === 'balanced');
  const lowBlocks = args.blocks.filter((b) => b.profile === 'low-latency');

  const bWithinStds = balancedBlocks
    .map((b) => b.stdDevRtlMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const bWithinRanges = balancedBlocks
    .map((b) => b.rangeRtlMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const lWithinStds = lowBlocks
    .map((b) => b.stdDevRtlMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const lWithinRanges = lowBlocks
    .map((b) => b.rangeRtlMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const allWithinStds = [...bWithinStds, ...lWithinStds];
  const allWithinRanges = [...bWithinRanges, ...lWithinRanges];

  const pooledWithinBlockStdDevMs =
    allWithinStds.length > 0
      ? Math.sqrt(
          allWithinStds.reduce((acc, s) => acc + s * s, 0) / allWithinStds.length
        )
      : null;

  const bRebuildStats = computeStatsFromValues(args.balancedStats.blockMeansMs);
  const lRebuildStats = computeStatsFromValues(args.lowLatencyStats.blockMeansMs);

  const rebuildRanges = [bRebuildStats.range, lRebuildStats.range].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v)
  );
  const maxBetweenRebuildRangeMs =
    rebuildRanges.length > 0 ? Math.max(...rebuildRanges) : null;

  const absoluteDiffMs =
    args.balancedStats.meanMs !== null && args.lowLatencyStats.meanMs !== null
      ? args.lowLatencyStats.meanMs - args.balancedStats.meanMs
      : null;
  const absMagnitudeMs =
    absoluteDiffMs !== null ? Math.abs(absoluteDiffMs) : null;
  const percentDiff =
    absoluteDiffMs !== null &&
    args.balancedStats.meanMs !== null &&
    args.balancedStats.meanMs > 0
      ? (absoluteDiffMs / args.balancedStats.meanMs) * 100
      : null;
  const medianDiffMs =
    args.balancedStats.medianMs !== null && args.lowLatencyStats.medianMs !== null
      ? args.lowLatencyStats.medianMs - args.balancedStats.medianMs
      : null;

  const cycleDiffs = args.cycles
    .map((c) => c.diffMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const cycleDiffStats = computeStatsFromValues(cycleDiffs);
  const consistentDirectionAcrossCycles =
    cycleDiffs.length >= 2 &&
    (cycleDiffs.every((d) => d < -0.05) || cycleDiffs.every((d) => d > 0.05));

  return {
    withinCycleVariability: {
      balancedMeanWithinStdDevMs:
        bWithinStds.length > 0
          ? bWithinStds.reduce((a, b) => a + b, 0) / bWithinStds.length
          : null,
      balancedMaxWithinRangeMs: bWithinRanges.length > 0 ? Math.max(...bWithinRanges) : null,
      lowLatencyMeanWithinStdDevMs:
        lWithinStds.length > 0
          ? lWithinStds.reduce((a, b) => a + b, 0) / lWithinStds.length
          : null,
      lowLatencyMaxWithinRangeMs: lWithinRanges.length > 0 ? Math.max(...lWithinRanges) : null,
      pooledWithinBlockStdDevMs,
      maxWithinBlockRangeMs: allWithinRanges.length > 0 ? Math.max(...allWithinRanges) : null,
    },
    betweenRebuildVariability: {
      balancedRebuildMeansMs: [...args.balancedStats.blockMeansMs],
      balancedBetweenRebuildRangeMs:
        args.balancedStats.blockMeansMs.length >= 2 ? bRebuildStats.range : null,
      balancedBetweenRebuildStdDevMs:
        args.balancedStats.blockMeansMs.length >= 2 ? bRebuildStats.stdDev : null,
      lowLatencyRebuildMeansMs: [...args.lowLatencyStats.blockMeansMs],
      lowLatencyBetweenRebuildRangeMs:
        args.lowLatencyStats.blockMeansMs.length >= 2 ? lRebuildStats.range : null,
      lowLatencyBetweenRebuildStdDevMs:
        args.lowLatencyStats.blockMeansMs.length >= 2 ? lRebuildStats.stdDev : null,
      maxBetweenRebuildRangeMs,
    },
    betweenProfileDifference: {
      absoluteDiffMs,
      absMagnitudeMs,
      percentDiff,
      medianDiffMs,
      interCycleDiffRangeMs: cycleDiffs.length >= 2 ? cycleDiffStats.range : null,
      interCycleDiffStdDevMs: cycleDiffs.length >= 2 ? cycleDiffStats.stdDev : null,
      consistentDirectionAcrossCycles,
    },
  };
}

function evaluateVerdict(args: {
  abortedByUser: boolean;
  limitationDetected: boolean;
  limitationReason: string | null;
  calibrationDiagnostic: CalibrationDiagnosticReport;
  cycles: readonly CycleComparisonRecord[];
  balancedStats: ProfileAggregateStats;
  lowLatencyStats: ProfileAggregateStats;
  variance: VarianceDecomposition;
}): {
  verdict: ControlledComparisonVerdict;
  headline: string;
  detail: string;
} {
  if (args.abortedByUser) {
    return {
      verdict: 'ABORTADO',
      headline: 'Comparación cancelada por el usuario',
      detail: 'La prueba G fue interrumpida y el motor fue restaurado de forma segura.',
    };
  }
  if (args.limitationDetected) {
    return {
      verdict: 'LIMITACIÓN',
      headline: 'No fue posible completar la comparación controlada con stream preservado',
      detail:
        args.limitationReason ??
        'El navegador o motor no permitió verificar el cambio efectivo de latencyHint conservando el MediaStream compartido.',
    };
  }

  if (args.calibrationDiagnostic.status === 'RECHAZADA') {
    return {
      verdict: 'INVÁLIDO',
      headline: 'Calibración física rechazada antes de iniciar los ciclos comparativos',
      detail:
        args.calibrationDiagnostic.rejectionReason ??
        'La señal de calibración no alcanzó los criterios mínimos de validez.',
    };
  }

  const bMean = args.balancedStats.meanMs;
  const lMean = args.lowLatencyStats.meanMs;
  const diff = args.variance.betweenProfileDifference.absoluteDiffMs;
  const absDiff = args.variance.betweenProfileDifference.absMagnitudeMs;
  const pct = args.variance.betweenProfileDifference.percentDiff;

  if (
    bMean === null ||
    lMean === null ||
    diff === null ||
    absDiff === null ||
    pct === null ||
    args.cycles.filter((c) => c.diffMs !== null).length < 2
  ) {
    return {
      verdict: 'INVÁLIDO',
      headline: 'Datos insuficientes o capturas inválidas para comparar perfiles',
      detail:
        args.calibrationDiagnostic.rejectionReason ??
        'No se reunieron suficientes capturas físicas válidas en ambos perfiles durante los ciclos comparativos.',
    };
  }

  const maxRebuildRange =
    args.variance.betweenRebuildVariability.maxBetweenRebuildRangeMs ?? 0;
  const maxWithinRange =
    args.variance.withinCycleVariability.maxWithinBlockRangeMs ?? 0;
  const pooledWithinStd =
    args.variance.withinCycleVariability.pooledWithinBlockStdDevMs ?? 0;
  const consistent =
    args.variance.betweenProfileDifference.consistentDirectionAcrossCycles;

  // Threshold requires difference to exceed noise floor (0.5 ms), within-cycle variability, and between-rebuild variability
  const noiseFloorMs = Math.max(0.5, maxRebuildRange, maxWithinRange, pooledWithinStd * 2);

  if (!consistent || absDiff <= noiseFloorMs) {
    return {
      verdict: 'INCONCLUSO',
      headline: `Diferencia no concluyente entre BALANCED y LOW LATENCY (${diff >= 0 ? '+' : ''}${diff.toFixed(2)} ms · ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`,
      detail: !consistent
        ? `Los ciclos mostraron direcciones inconsistentes (${args.cycles.map((c) => (c.diffMs !== null ? `${c.diffMs >= 0 ? '+' : ''}${c.diffMs.toFixed(2)} ms` : 'N/D')).join(', ')}). No se puede afirmar que LOW LATENCY reduzca físicamente la RTL en este hardware.`
        : `La diferencia observada (${absDiff.toFixed(2)} ms) es menor o comparable a la variabilidad experimental (entre reconstrucciones max=${maxRebuildRange.toFixed(2)} ms, intra-ciclo max=${maxWithinRange.toFixed(2)} ms, 2σ=${(pooledWithinStd * 2).toFixed(2)} ms). Resultado honestamente INCONCLUSO.`,
    };
  }

  if (diff < 0) {
    return {
      verdict: 'LOW_LATENCY_MEJORA',
      headline: `LOW LATENCY redujo la RTL física en ${Math.abs(diff).toFixed(2)} ms (${Math.abs(pct).toFixed(2)}%)`,
      detail: `En los ${args.cycles.length} ciclos comparativos (incluyendo orden alternado), latencyHint="interactive" produjo consistentemente menor RTL promedio (${lMean.toFixed(2)} ms vs ${bMean.toFixed(2)} ms), superando la variabilidad intra-ciclo (${maxWithinRange.toFixed(2)} ms) y entre reconstrucciones (${maxRebuildRange.toFixed(2)} ms).`,
    };
  }

  return {
    verdict: 'BALANCED_MENOR_RTL',
    headline: `BALANCED obtuvo menor RTL física por ${diff.toFixed(2)} ms (${pct.toFixed(2)}%)`,
    detail: `En los ${args.cycles.length} ciclos comparativos, latencyHint="interactive" mostró mayor RTL promedio (${lMean.toFixed(2)} ms vs ${bMean.toFixed(2)} ms), superando el umbral de variabilidad (${noiseFloorMs.toFixed(2)} ms).`,
  };
}

interface BlockScheduleStep {
  blockId: string;
  cycleIndex: number;
  orderInCycle: number;
  cycleOrderLabel: 'B → L' | 'L → B';
  isReturnReproducibilityCheck: boolean;
  targetProfile: ComparisonTargetProfile;
  requiresRebuild: boolean;
}

export class ControlledProfileComparisonRunner {
  private active = false;
  private aborted = false;
  private abortReason: string | null = null;
  private activeTester: PhysicalLoopbackLatencyTester | null = null;
  private activeSleepReject: ((err: Error) => void) | null = null;

  public isActive(): boolean {
    return this.active;
  }

  public abort(reason = 'Prueba G cancelada por el usuario.'): void {
    if (!this.active) return;
    this.aborted = true;
    this.abortReason = reason;
    this.activeSleepReject?.(new Error(reason));
    this.activeSleepReject = null;
    this.activeTester?.abort();
  }

  private assertNotAborted(): void {
    if (this.aborted) {
      throw new Error(this.abortReason ?? 'Prueba G cancelada por el usuario.');
    }
  }

  private sleepCancellable(ms: number): Promise<void> {
    const safeMs = Math.max(0, ms);
    if (safeMs === 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      if (this.aborted) {
        reject(new Error(this.abortReason ?? 'Prueba G cancelada por el usuario.'));
        return;
      }
      const timer = setTimeout(() => {
        this.activeSleepReject = null;
        resolve();
      }, safeMs);
      this.activeSleepReject = (err: Error) => {
        clearTimeout(timer);
        this.activeSleepReject = null;
        reject(err);
      };
    });
  }

  public async run(
    controller: HardwareValidationController,
    options: ControlledProfileComparisonOptions = {}
  ): Promise<ControlledProfileComparisonReport> {
    if (this.active) {
      throw new Error('Ya hay una comparación física controlada (Prueba G) en curso.');
    }

    this.active = true;
    this.aborted = false;
    this.abortReason = null;

    const runId = `test-g-${Date.now()}`;
    const startedMs = Date.now();
    const startedAtIso = new Date(startedMs).toISOString();

    const cycleCount = Math.max(1, Math.min(5, Math.round(options.cycleCount ?? 3)));
    const trialsPerBlock = Math.max(3, Math.min(8, Math.round(options.trialsPerBlock ?? 5)));
    const stabilizationWindowMs = Math.max(
      0,
      Math.min(3000, Math.round(options.stabilizationWindowMs ?? 500))
    );
    const interBlockPauseMs = Math.max(
      0,
      Math.min(3000, Math.round(options.interBlockPauseMs ?? 150))
    );
    const inputChannelIndex = Math.max(0, Math.floor(options.inputChannelIndex ?? 0));
    const outputChannelIndex = Math.max(0, Math.floor(options.outputChannelIndex ?? 0));
    const requireAudioBoxGo = options.requireAudioBoxGo ?? true;

    const warnings: string[] = [];
    const errors: string[] = [];
    const blocks: ControlledProfileBlockRecord[] = [];
    const allTrials: ControlledProfileTrialRecord[] = [];
    const pushWarning = (w: string) => {
      if (w && !warnings.includes(w)) warnings.push(w);
    };
    const pushError = (e: string) => {
      if (e && !errors.includes(e)) errors.push(e);
    };

    const schedule: BlockScheduleStep[] = [];
    for (let c = 1; c <= cycleCount; c++) {
      if (c === 1) {
        schedule.push(
          {
            blockId: 'C1-B1',
            cycleIndex: 1,
            orderInCycle: 1,
            cycleOrderLabel: 'B → L',
            isReturnReproducibilityCheck: false,
            targetProfile: 'balanced',
            requiresRebuild: false, // verified explicitly on pre-aligned BALANCED context
          },
          {
            blockId: 'C1-L1',
            cycleIndex: 1,
            orderInCycle: 2,
            cycleOrderLabel: 'B → L',
            isReturnReproducibilityCheck: false,
            targetProfile: 'low-latency',
            requiresRebuild: true,
          },
          {
            blockId: 'C1-B2',
            cycleIndex: 1,
            orderInCycle: 3,
            cycleOrderLabel: 'B → L',
            isReturnReproducibilityCheck: true,
            targetProfile: 'balanced',
            requiresRebuild: true,
          }
        );
      } else if (c % 2 === 0) {
        // Alternating order: L -> B
        schedule.push(
          {
            blockId: `C${c}-L1`,
            cycleIndex: c,
            orderInCycle: 1,
            cycleOrderLabel: 'L → B',
            isReturnReproducibilityCheck: false,
            targetProfile: 'low-latency',
            requiresRebuild: true,
          },
          {
            blockId: `C${c}-B1`,
            cycleIndex: c,
            orderInCycle: 2,
            cycleOrderLabel: 'L → B',
            isReturnReproducibilityCheck: false,
            targetProfile: 'balanced',
            requiresRebuild: true,
          }
        );
      } else {
        // Order: B -> L (with fresh rebuild for BALANCED as well so rebuild variance is symmetric)
        schedule.push(
          {
            blockId: `C${c}-B1`,
            cycleIndex: c,
            orderInCycle: 1,
            cycleOrderLabel: 'B → L',
            isReturnReproducibilityCheck: false,
            targetProfile: 'balanced',
            requiresRebuild: true,
          },
          {
            blockId: `C${c}-L1`,
            cycleIndex: c,
            orderInCycle: 2,
            cycleOrderLabel: 'B → L',
            isReturnReproducibilityCheck: false,
            targetProfile: 'low-latency',
            requiresRebuild: true,
          }
        );
      }
    }

    let initialProfile: PerformanceProfileId = controller.getPerformanceProfile();
    let initialCtx: AudioContext | null = null;
    let initialCtxLogicalId = 'ctx-unavailable';
    let initialSampleRate = 48000;
    let initialBackend = 'uninitialized';
    let initialStreamId: string | null = null;
    let selectedIn = { deviceId: 'default', label: 'Entrada seleccionada', isAudioBox: false };
    let selectedOutId = 'default';
    let selectedOutLabel = 'Salida predeterminada del sistema';
    let audioBoxAvailable = false;
    let acquisitionMode: SharedMediaStreamAcquisitionMode | 'unacquired' = 'unacquired';
    let calibratedGain: number | null = null;
    let totalRebuildsExecuted = 0;
    let limitationDetected = false;
    let limitationReason: string | null = null;
    let baselineEngineStreamIds: string[] = [];
    let currentCtxLogicalId = 'ctx-unavailable';
    let currentHintPassed: AudioContextLatencyCategory | null = null;
    let currentStreamId: string | null = null;
    let currentStreamLive = false;
    let boundSession: BoundLoopbackSessionHandle | null = null;
    let tester: PhysicalLoopbackLatencyTester | null = null;
    let activePhase: ControlledComparisonPhaseId = 'preparing';
    let currentCycleIndex = 0;
    let currentBlockIndex = 0;
    let currentProfileInRun: ComparisonTargetProfile | null = null;
    let trialSeqInRun = 1;

    // Calibration & Routing Instrumentation (preserved even when Test G aborts early)
    const calibrationAttempts: CalibrationAttemptRecord[] = [];
    let calStatus: 'APROBADA' | 'RECHAZADA' | 'NO_EJECUTADA' = 'NO_EJECUTADA';
    let calSuspectedCause: CalibrationSuspectedCause = 'none';
    let calRejectionReason: string | null = null;
    let calSuggestedSafeGain: number | null = null;
    let calNoiseFloorRms: number | null = null;
    let calNoiseFloorPeak: number | null = null;
    let calNoiseFloorMin: number | null = null;
    let calNoiseFloorMax: number | null = null;
    let calNoiseSampleCount = 0;
    let calStabilDiscardedSamples = 0;
    let calHadInputSignalBus = false;
    let calInputChannelCount: number | null = null;
    let calTrackSampleRate: number | null = null;
    let calEffectiveSinkId = 'default';
    let calOutputSinkApplied = false;
    let calSharedStreamMatchesInput = false;
    let calChecklist: string[] = [];

    const emitProgress = (override?: Partial<ControlledComparisonProgress>) => {
      options.onProgress?.({
        phase: override?.phase ?? activePhase,
        phaseLabel: override?.phaseLabel ?? 'Comparación física controlada (Prueba G)',
        cycleIndex: override?.cycleIndex ?? currentCycleIndex,
        totalCycles: cycleCount,
        blockIndex: override?.blockIndex ?? currentBlockIndex,
        totalBlocks: schedule.length,
        activeProfile: override?.activeProfile !== undefined ? override.activeProfile : currentProfileInRun,
        trialIndex: override?.trialIndex ?? 0,
        totalTrials: override?.totalTrials ?? trialsPerBlock,
        audioContextLogicalId: override?.audioContextLogicalId ?? currentCtxLogicalId,
        latencyHintPassedToConstructor:
          override?.latencyHintPassedToConstructor !== undefined
            ? override.latencyHintPassedToConstructor
            : currentHintPassed,
        streamId: override?.streamId !== undefined ? override.streamId : currentStreamId,
        streamLive: override?.streamLive ?? currentStreamLive,
        elapsedMs: Math.max(0, Date.now() - startedMs),
        recentTrials: allTrials.slice(-10),
        warnings: [...warnings],
      });
    };

    try {
      // ============================================================
      // 1. PRE-FLIGHT PREPARATION & SHARED STREAM VERIFICATION
      // ============================================================
      emitProgress({
        phase: 'preparing',
        phaseLabel: 'Verificando seguridad, frecuencia 48 kHz y stream compartido',
      });

      const safetyBefore = controller.checkSafety();
      const diagBefore = controller.getDiagnostics();
      initialBackend = diagBefore.audioEngine.backend;
      const reinitBefore = controller.getControlledReinitStatus();
      initialProfile = controller.getPerformanceProfile();

      initialCtx = await controller.getMainAudioContext();
      this.assertNotAborted();

      if (initialCtx && initialCtx.state === 'suspended' && typeof initialCtx.resume === 'function') {
        try {
          await initialCtx.resume();
        } catch {
          // verified below
        }
      }

      const diag = controller.getDiagnostics();
      initialCtxLogicalId = getLogicalAudioContextId(initialCtx);
      currentCtxLogicalId = initialCtxLogicalId;
      initialSampleRate = initialCtx?.sampleRate || diag.audioEngine.deviceSampleRate || 48000;
      currentHintPassed =
        reinitBefore.lastConstructorOptions?.passedLatencyHint ??
        reinitBefore.appliedLatencyHint ??
        null;

      selectedIn = pickSelectedInput(diag, options.inputDeviceId);
      selectedOutId = diag.audioEngine.selectedOutputDeviceId ?? 'default';
      const outObj = diag.detectedOutputs.find((d) => d.deviceId === selectedOutId);
      selectedOutLabel =
        outObj?.label ??
        (selectedOutId !== 'default' ? selectedOutId : 'Salida predeterminada del sistema');
      audioBoxAvailable = diag.detectedInputs.some(
        (d) => !d.isVirtual && /audiobox|presonus/i.test(`${d.label} ${d.profileName ?? ''}`)
      );
      calEffectiveSinkId =
        ((initialCtx as (AudioContext & { sinkId?: string }) | null)?.sinkId ||
          selectedOutId ||
          'default');
      calOutputSinkApplied = Boolean(diag.audioEngine.outputSinkApplied);

      baselineEngineStreamIds = controller.getEngineOpenStreamIds?.()
        ? [...controller.getEngineOpenStreamIds()]
        : [];
      const sharedManager = controller.getSharedMediaStreamManager?.();

      const blockers: string[] = [];
      if (!safetyBefore.safe) {
        blockers.push(...safetyBefore.reasons);
      }
      if (!initialCtx || initialCtx.state !== 'running') {
        blockers.push(
          `AudioContext principal debe estar en estado running (actual: "${initialCtx?.state ?? 'uninitialized'}").`
        );
      }
      if (diag.audioEngine.backend !== 'audioworklet') {
        blockers.push(
          `Backend requerido AudioWorklet (actual: "${diag.audioEngine.backend}").`
        );
      }
      if (
        initialSampleRate <= 0 ||
        Math.abs(initialSampleRate - diag.audioEngine.deviceSampleRate) > 1
      ) {
        blockers.push(
          `Frecuencia inconsistente entre contexto (${initialSampleRate} Hz) y dispositivo (${diag.audioEngine.deviceSampleRate} Hz).`
        );
      }
      if (initialSampleRate !== 48000) {
        pushWarning(
          `La frecuencia activa es ${initialSampleRate} Hz (se esperaba 48.000 Hz para referencia AudioBox GO). Se mantiene exactamente la misma frecuencia en ambos perfiles.`
        );
      }
      if (requireAudioBoxGo && !audioBoxAvailable) {
        blockers.push('No se detectó PreSonus AudioBox GO entre los dispositivos de entrada.');
      }
      if (typeof controller.reconstructAudioContextControlled !== 'function') {
        limitationDetected = true;
        limitationReason =
          'El controlador de reconstrucción controlada del AudioContext (reconstructAudioContextControlled) no está conectado en este entorno.';
      }
      if (reinitBefore.requiresControlledReinit) {
        pushWarning(
          'Existía una reinicialización de perfil pendiente; la Prueba G inicializará explícitamente BALANCED antes del Ciclo 1.'
        );
      }

      if (blockers.length > 0) {
        calStatus = 'RECHAZADA';
        calSuspectedCause = 'precondition-or-stream';
        calRejectionReason = blockers.join(' | ');
        calChecklist = [
          'Verificá que el motor esté en STOP, sin reproducción ni grabación activa, MON OFF y AUX loopback apagado.',
          'Confirmá AudioContext en running con PreSonus AudioBox GO conectada a 48.000 Hz.',
        ];
        throw new Error(calRejectionReason);
      }

      const sharedCompat = controller.inspectSharedStreamCompatibility
        ? controller.inspectSharedStreamCompatibility({
            deviceId: selectedIn.deviceId,
            minChannels: inputChannelIndex + 1,
            requiredSampleRate: initialSampleRate,
            requireRawCaptureConstraints: true,
          })
        : sharedManager
          ? sharedManager.inspectCompatibility({
              deviceId: selectedIn.deviceId,
              minChannels: inputChannelIndex + 1,
              requiredSampleRate: initialSampleRate,
              ownerRoleFilter: 'audio-engine',
              requireRawCaptureConstraints: true,
            })
          : {
              compatible: false,
              entry: null,
              reason: 'no-active-stream' as const,
              detail: 'Inspección de streams compartidos no disponible.',
            };

      calSharedStreamMatchesInput = Boolean(
        sharedCompat.compatible &&
          sharedCompat.entry &&
          (!sharedCompat.entry.deviceId ||
            selectedIn.deviceId === 'default' ||
            sharedCompat.entry.deviceId === selectedIn.deviceId)
      );
      if (sharedCompat.entry?.stream) {
        const entryTrack = sharedCompat.entry.stream.getAudioTracks?.()[0];
        const entrySettings = entryTrack?.getSettings?.();
        calTrackSampleRate =
          typeof entrySettings?.sampleRate === 'number' && Number.isFinite(entrySettings.sampleRate)
            ? entrySettings.sampleRate
            : null;
        calInputChannelCount =
          typeof entrySettings?.channelCount === 'number' && Number.isFinite(entrySettings.channelCount)
            ? entrySettings.channelCount
            : sharedCompat.entry.channelCount ?? null;
      }

      if (!sharedCompat.compatible || !sharedCompat.entry || !isMediaStreamLive(sharedCompat.entry.stream)) {
        limitationDetected = true;
        limitationReason = `No hay un MediaStream compartido vivo y compatible en AudioEngine para conservar durante reconstrucciones (${sharedCompat.detail}). La Prueba G NO abre streams independientes silenciosamente.`;
        calStatus = 'NO_EJECUTADA';
        calSuspectedCause = 'precondition-or-stream';
        calRejectionReason = limitationReason;
        pushWarning(limitationReason);
      }

      if (!limitationDetected && initialCtx) {
        tester = options.testerFactory
          ? options.testerFactory()
          : new PhysicalLoopbackLatencyTester();
        this.activeTester = tester;

        try {
          boundSession = await tester.openBoundLoopbackSession({
            audioContext: initialCtx,
            experimentMode: 'test-g-profile-comparison',
            performanceProfile: diag.audioEngine.performanceProfile,
            requestedLatencyHint: diag.audioEngine.latencyBreakdown.requestedLatencyHint,
            appliedLatencyHint: diag.audioEngine.latencyBreakdown.appliedLatencyHint,
            audioBackend: diag.audioEngine.backend,
            inputDeviceId: selectedIn.deviceId,
            inputDeviceLabel: selectedIn.label,
            inputChannelIndex,
            outputDeviceId: selectedOutId,
            outputDeviceLabel: selectedOutLabel,
            availableOutputDevicesCount: diag.detectedOutputs.length,
            outputChannelIndex,
            outputSinkApplied: diag.audioEngine.outputSinkApplied,
            outputSinkWarning: diag.audioEngine.outputSinkWarning,
            engineOpenStreamIds: baselineEngineStreamIds,
            engineStreamsForSelectedDeviceCount: baselineEngineStreamIds.length,
            getEngineOpenStreamIds: controller.getEngineOpenStreamIds,
            acquireSharedInputStream: controller.acquireSharedInputStream,
            sharedStreamManager: sharedManager,
            // CRITICAL (Req 2): Never silently fall back to independent getUserMedia
            allowIndependentFallback: false,
            trialCount: trialsPerBlock,
            outputGain: clampCalGain(options.initialProbeGain ?? 0.12),
            probeDurationMs: options.probeDurationMs,
            captureWindowMs: options.captureWindowMs,
            interTrialPauseMs: options.interTrialPauseMs,
            stabilizationWindowMs,
            safetyCheck: () => {
              const s = controller.checkSafety();
              return s.safe ? { safe: true } : { safe: false, reason: s.reasons[0] };
            },
            createWorkletNode: options.createWorkletNode,
            mediaDevices: options.mediaDevices,
            workletModuleUrl: options.workletModuleUrl,
          });
        } catch (openErr) {
          if (openErr instanceof SharedStreamConsentRequiredError) {
            limitationDetected = true;
            limitationReason = `No se pudo adquirir el stream compartido de AudioEngine (${openErr.detail}). La Prueba G se detiene sin abrir streams independientes.`;
            pushWarning(limitationReason);
          } else {
            throw openErr;
          }
        }
      }

      if (!limitationDetected && boundSession && initialCtx) {
        initialStreamId = boundSession.streamId;
        currentStreamId = boundSession.streamId;
        currentStreamLive = boundSession.isStreamLive();
        acquisitionMode = boundSession.acquisitionMode;

        // Helper for controlled AudioContext rebuild while strictly preserving the same shared stream
        const rebuildAndRebind = async (
          targetProfile: ComparisonTargetProfile,
          reasonText: string
        ): Promise<{
          ok: boolean;
          previousCtxId: string;
          nextCtx: AudioContext | null;
          nextCtxId: string;
          passedLatencyHint: AudioContextLatencyCategory | null;
          appliedLatencyHint: AudioContextLatencyCategory | null;
          usedFallbackWithoutOptions: boolean;
          backend: string;
          outputDeviceId?: string;
          outputDeviceLabel?: string;
          outputSinkApplied?: boolean;
          outputSinkWarning?: string | null;
          limitationMsg: string | null;
        }> => {
          const prevCtx = boundSession!.ctx;
          const prevCtxId = getLogicalAudioContextId(prevCtx);
          activePhase = 'rebuilding-context';
          emitProgress({
            phase: 'rebuilding-context',
            phaseLabel: reasonText,
            activeProfile: targetProfile,
          });

          // Detach ONLY bound tester graph nodes; keep SharedStreamLease open & stream live
          boundSession!.detachNodesForRebuild();

          if (!boundSession!.isStreamLive()) {
            return {
              ok: false,
              previousCtxId: prevCtxId,
              nextCtx: null,
              nextCtxId: 'ctx-unavailable',
              passedLatencyHint: null,
              appliedLatencyHint: null,
              usedFallbackWithoutOptions: false,
              backend: 'uninitialized',
              limitationMsg:
                'El MediaStream compartido dejó de estar en estado live antes de reconstruir AudioContext.',
            };
          }

          const transition = await controller.reconstructAudioContextControlled!({
            reason: 'profile-latency-hint',
            targetProfile,
          });
          totalRebuildsExecuted += transition.rebuilt ? 1 : 0;
          this.assertNotAborted();

          const freshDiag = controller.getDiagnostics();
          const freshReinit = controller.getControlledReinitStatus();
          const nextCtx = transition.audioContext ?? (await controller.getMainAudioContext());
          const nextCtxId = getLogicalAudioContextId(nextCtx);
          const expectedHint = resolvePerformanceProfile(targetProfile).audioContextLatencyHint;

          const ctorRecord: AudioContextConstructorOptionsRecord | null =
            transition.constructorOptionsPassed ?? freshReinit.lastConstructorOptions ?? null;
          const passedHint: AudioContextLatencyCategory | null = ctorRecord
            ? ctorRecord.passedLatencyHint
            : transition.appliedLatencyHint ?? freshReinit.appliedLatencyHint;
          const usedFallback = ctorRecord?.usedFallbackWithoutOptions ?? false;

          currentCtxLogicalId = nextCtxId;
          currentHintPassed = passedHint;
          currentStreamLive = boundSession!.isStreamLive();

          if (!transition.ok || !nextCtx || (nextCtx.state as string) === 'closed') {
            return {
              ok: false,
              previousCtxId: prevCtxId,
              nextCtx,
              nextCtxId,
              passedLatencyHint: passedHint,
              appliedLatencyHint: transition.appliedLatencyHint,
              usedFallbackWithoutOptions: usedFallback,
              backend: transition.backend,
              limitationMsg: `AudioEngine no pudo reconstruir AudioContext para ${targetProfile}: ${transition.error ?? 'contexto no disponible'}.`,
            };
          }

          if (nextCtx === prevCtx) {
            return {
              ok: false,
              previousCtxId: prevCtxId,
              nextCtx,
              nextCtxId,
              passedLatencyHint: passedHint,
              appliedLatencyHint: transition.appliedLatencyHint,
              usedFallbackWithoutOptions: usedFallback,
              backend: transition.backend,
              limitationMsg:
                'AudioEngine devolvió exactamente la misma instancia de AudioContext tras reconstructAudioContextControlled(); no hubo reconstrucción real.',
            };
          }

          if (nextCtx.state === 'suspended' && typeof nextCtx.resume === 'function') {
            try {
              await nextCtx.resume();
            } catch {
              // checked below
            }
          }
          if (nextCtx.state !== 'running') {
            return {
              ok: false,
              previousCtxId: prevCtxId,
              nextCtx,
              nextCtxId,
              passedLatencyHint: passedHint,
              appliedLatencyHint: transition.appliedLatencyHint,
              usedFallbackWithoutOptions: usedFallback,
              backend: transition.backend,
              limitationMsg: `El nuevo AudioContext (${nextCtxId}) no quedó en estado running (estado="${nextCtx.state}").`,
            };
          }

          if (passedHint !== expectedHint || usedFallback) {
            return {
              ok: false,
              previousCtxId: prevCtxId,
              nextCtx,
              nextCtxId,
              passedLatencyHint: passedHint,
              appliedLatencyHint: transition.appliedLatencyHint,
              usedFallbackWithoutOptions: usedFallback,
              backend: transition.backend,
              limitationMsg: `El constructor de ${nextCtxId} NO recibió el latencyHint esperado "${expectedHint}" (recibido="${passedHint ?? 'null'}", fallbackSinOpciones=${String(usedFallback)}).`,
            };
          }

          if (!boundSession!.isStreamLive()) {
            return {
              ok: false,
              previousCtxId: prevCtxId,
              nextCtx,
              nextCtxId,
              passedLatencyHint: passedHint,
              appliedLatencyHint: transition.appliedLatencyHint,
              usedFallbackWithoutOptions: usedFallback,
              backend: transition.backend,
              limitationMsg:
                'Al cerrar el AudioContext anterior, el navegador terminó el MediaStream compartido (readyState != "live"). La Prueba G se detiene sin abrir un stream independiente.',
            };
          }

          if (transition.backend !== 'audioworklet') {
            return {
              ok: false,
              previousCtxId: prevCtxId,
              nextCtx,
              nextCtxId,
              passedLatencyHint: passedHint,
              appliedLatencyHint: transition.appliedLatencyHint,
              usedFallbackWithoutOptions: usedFallback,
              backend: transition.backend,
              limitationMsg: `El nuevo AudioContext (${nextCtxId}) cayó a backend "${transition.backend}" en lugar de AudioWorklet.`,
            };
          }

          if (Math.abs((nextCtx.sampleRate || 0) - initialSampleRate) > 1) {
            return {
              ok: false,
              previousCtxId: prevCtxId,
              nextCtx,
              nextCtxId,
              passedLatencyHint: passedHint,
              appliedLatencyHint: transition.appliedLatencyHint,
              usedFallbackWithoutOptions: usedFallback,
              backend: transition.backend,
              limitationMsg: `Cambio inesperado de frecuencia tras reconstruir (${initialSampleRate} Hz → ${nextCtx.sampleRate} Hz).`,
            };
          }

          const outDevId = freshDiag.audioEngine.selectedOutputDeviceId ?? selectedOutId;
          const matchedOut = freshDiag.detectedOutputs.find((d) => d.deviceId === outDevId);

          try {
            await boundSession!.rebindToAudioContext(nextCtx, {
              performanceProfile: targetProfile,
              requestedLatencyHint: expectedHint,
              appliedLatencyHint: freshReinit.appliedLatencyHint,
              audioBackend: freshDiag.audioEngine.backend,
              outputDeviceId: outDevId,
              outputDeviceLabel: matchedOut?.label ?? selectedOutLabel,
              availableOutputDevicesCount: freshDiag.detectedOutputs.length,
              outputSinkApplied: freshDiag.audioEngine.outputSinkApplied,
              outputSinkWarning: freshDiag.audioEngine.outputSinkWarning,
            });
          } catch (bindErr) {
            const bindMsg = bindErr instanceof Error ? bindErr.message : String(bindErr ?? '');
            return {
              ok: false,
              previousCtxId: prevCtxId,
              nextCtx,
              nextCtxId,
              passedLatencyHint: passedHint,
              appliedLatencyHint: transition.appliedLatencyHint,
              usedFallbackWithoutOptions: usedFallback,
              backend: transition.backend,
              limitationMsg: `El navegador rechazó reconectar el MediaStream compartido en el nuevo AudioContext (${nextCtxId}): ${bindMsg}. No se abre un stream independiente.`,
            };
          }

          return {
            ok: true,
            previousCtxId: prevCtxId,
            nextCtx,
            nextCtxId,
            passedLatencyHint: passedHint,
            appliedLatencyHint: transition.appliedLatencyHint,
            usedFallbackWithoutOptions: usedFallback,
            backend: freshDiag.audioEngine.backend,
            outputDeviceId: outDevId,
            outputDeviceLabel: matchedOut?.label ?? selectedOutLabel,
            outputSinkApplied: freshDiag.audioEngine.outputSinkApplied,
            outputSinkWarning: freshDiag.audioEngine.outputSinkWarning,
            limitationMsg: null,
          };
        };

        // Ensure starting AudioContext before Calibration & C1-B1 is genuinely BALANCED ('balanced')
        const currentInitReinit = controller.getControlledReinitStatus();
        const initPassedHint =
          currentInitReinit.lastConstructorOptions?.passedLatencyHint ??
          currentInitReinit.appliedLatencyHint;
        if (
          controller.getPerformanceProfile() !== 'balanced' ||
          initPassedHint !== 'balanced' ||
          currentInitReinit.requiresControlledReinit
        ) {
          const prepBalanced = await rebuildAndRebind(
            'balanced',
            'Inicializando AudioContext controlado en perfil BALANCED antes del Ciclo 1'
          );
          if (!prepBalanced.ok) {
            limitationDetected = true;
            limitationReason = prepBalanced.limitationMsg;
            pushWarning(limitationReason ?? 'Fallo inicializando BALANCED');
          }
        }

        // ============================================================
        // 2. ONE-TIME SAFE CALIBRATION (FIXED GAIN FOR ALL CYCLES)
        // ============================================================
        if (!limitationDetected) {
          activePhase = 'safety-calibration';
          currentProfileInRun = 'balanced';
          emitProgress({
            phase: 'safety-calibration',
            phaseLabel: 'Calibración única de nivel seguro (ganancia fija para todo el ensayo)',
          });

          const activeCalDiag = controller.getDiagnostics();
          const activeCalCtx = boundSession.ctx;
          calEffectiveSinkId =
            ((activeCalCtx as AudioContext & { sinkId?: string }).sinkId ||
              activeCalDiag.audioEngine.selectedOutputDeviceId ||
              selectedOutId ||
              'default');
          calOutputSinkApplied = Boolean(activeCalDiag.audioEngine.outputSinkApplied);
          const preTrack = boundSession.stream.getAudioTracks?.()[0];
          const preSettings = preTrack?.getSettings?.();
          calTrackSampleRate =
            typeof preSettings?.sampleRate === 'number' && Number.isFinite(preSettings.sampleRate)
              ? preSettings.sampleRate
              : calTrackSampleRate;

          const preflight = await boundSession.runStabilizationAndNoiseCheck({
            stabilizationWindowMs,
            inputChannelIndex,
          });
          this.assertNotAborted();

          calStabilDiscardedSamples = preflight.stabilization.discardedSamples;
          calHadInputSignalBus = preflight.hadInputSignalBus;
          calInputChannelCount = preflight.inputChannelCount || calInputChannelCount;
          calNoiseFloorRms = preflight.noiseFloor.rms;
          calNoiseFloorPeak = preflight.noiseFloor.peak;
          calNoiseFloorMin = preflight.noiseFloor.min ?? -preflight.noiseFloor.peak;
          calNoiseFloorMax = preflight.noiseFloor.max ?? preflight.noiseFloor.peak;
          calNoiseSampleCount = preflight.noiseFloor.sampleCount ?? 0;

          if (!preflight.stabilization.confirmed) {
            calStatus = 'RECHAZADA';
            calSuspectedCause = 'precondition-or-stream';
            calRejectionReason =
              preflight.stabilization.note ??
              'La ruta de loopback no confirmó flujo estable durante la calibración inicial.';
            calChecklist = [
              'Verificá que AudioContext siga running y el track de entrada en estado live.',
              `Muestras descartadas en estabilización: ${preflight.stabilization.discardedSamples}.`,
            ];
            throw new Error(calRejectionReason);
          }
          if (preflight.noiseFloor.clipped || preflight.noiseFloor.excessiveNoise) {
            calStatus = 'RECHAZADA';
            calSuspectedCause = preflight.noiseFloor.clipped
              ? 'input-clipping'
              : 'excessive-background-noise';
            calRejectionReason = preflight.noiseFloor.clipped
              ? `Clipping detectado antes de emitir señal (RMS=${preflight.noiseFloor.rms.toFixed(4)}, pico=${preflight.noiseFloor.peak.toFixed(4)}). Bajá ganancia de entrada / Main Out.`
              : `Ruido ambiente o realimentación excesiva antes de emitir el impulso de prueba (RMS=${preflight.noiseFloor.rms.toFixed(4)}, pico=${preflight.noiseFloor.peak.toFixed(4)}).`;
            calChecklist = preflight.noiseFloor.clipped
              ? [
                  'Bajá la ganancia de entrada (Mic/Line 1) y el nivel Main Out hasta eliminar picos >= 0.985.',
                ]
              : [
                  'Colocá la perilla MIXER de la AudioBox GO en Playback (hacia la derecha) para evitar bucle directo analógico.',
                  'Verificá que MON esté en OFF y no haya micrófonos abiertos captando monitores.',
                ];
            throw new Error(calRejectionReason);
          }

          let calGain = clampCalGain(options.initialProbeGain ?? 0.12);
          let calibrationAccepted = false;
          let calFailReason: string | null = null;
          const outputStateDesc = `${selectedOutLabel} · chOut=${outputChannelIndex + 1} (Main Out 1/L) · sink=${calEffectiveSinkId} · aplicado=${String(calOutputSinkApplied)}`;

          for (let attempt = 1; attempt <= 5; attempt++) {
            this.assertNotAborted();
            const calTrial: PhysicalLoopbackTrialResult = await boundSession.emitSingleProbeCheck({
              trialIndex: attempt,
              outputGain: calGain,
              probeDurationMs: options.probeDurationMs,
              captureWindowMs: options.captureWindowMs,
              inputChannelIndex,
              outputChannelIndex,
              noiseFloor: preflight.noiseFloor,
            });

            const attemptRecord: CalibrationAttemptRecord = {
              attemptIndex: attempt,
              requestedGain: calTrial.requestedGain ?? calGain,
              appliedGain: calTrial.appliedGain ?? calGain,
              valid: calTrial.valid,
              invalidReason: calTrial.invalidReason,
              invalidDetail: calTrial.invalidDetail,
              signalRms: calTrial.captureRms,
              signalActiveRms: calTrial.signalActiveRms ?? calTrial.captureRms,
              noiseFloorRms: calTrial.noiseFloorRms ?? preflight.noiseFloor.rms,
              noiseFloorPeak: calTrial.noiseFloorPeak ?? preflight.noiseFloor.peak,
              peak: calTrial.capturePeak,
              truePeak: calTrial.captureTruePeak ?? calTrial.capturePeak,
              minLevel: calTrial.captureMin ?? null,
              maxLevel: calTrial.captureMax ?? null,
              snrDb: calTrial.snrDb,
              activeSnrDb: calTrial.activeSnrDb ?? calTrial.snrDb,
              requiredMinSnrDb: calTrial.thresholds?.minActiveSnrDb ?? 6.0,
              requiredPeakRatioVsNoise: calTrial.thresholds?.noisePeakMultiplier ?? 1.8,
              requiredMinCorrelation: calTrial.thresholds?.minCorrelation ?? 0.55,
              validSampleCount: calTrial.validSampleCount ?? 0,
              discardedSamples: calTrial.discardedSamples ?? 0,
              captureSampleRate: calTrial.sampleRate ?? initialSampleRate,
              inputChannelIndex,
              inputChannelCount: calTrial.inputChannelCount ?? calInputChannelCount,
              outputChannelIndex,
              generatedSignalState:
                calTrial.generatedSignalState ?? `chirp@gain=${calGain.toFixed(3)},chOut=${outputChannelIndex + 1}`,
              physicalOutputState: outputStateDesc,
              correlation: calTrial.correlation,
              secondaryPeakCorrelation: calTrial.secondaryPeakCorrelation,
              peakToSecondaryMargin: calTrial.peakToSecondaryMargin,
              clipped: calTrial.clipped,
              rejectionReason: calTrial.valid ? null : calTrial.invalidDetail,
            };
            calibrationAttempts.push(attemptRecord);

            if (calTrial.invalidReason === 'insufficient-capture') {
              calSuspectedCause = 'precondition-or-stream';
              calFailReason =
                calTrial.invalidDetail ??
                'Ventana de captura insuficiente o muestras no válidas durante calibración.';
              break;
            }

            if (calTrial.invalidReason === 'ambiguous-peak') {
              calSuspectedCause = 'feedback-or-mix-knob';
              calFailReason =
                calTrial.invalidDetail ??
                'Riesgo de realimentación o picos ambiguos en calibración inicial. Verificá MON OFF y MIX en Playback.';
              break;
            }

            if (calTrial.clipped || calTrial.capturePeak >= 0.88) {
              const nextG = clampCalGain(calGain * 0.55);
              if (nextG >= calGain - 0.002) {
                calSuspectedCause = 'input-clipping';
                calFailReason = `Clipping persistente al nivel mínimo del generador (${calGain.toFixed(3)}, pico=${calTrial.capturePeak.toFixed(3)}, truePeak=${(calTrial.captureTruePeak ?? calTrial.capturePeak).toFixed(3)}).`;
                break;
              }
              calGain = nextG;
              continue;
            }

            if (calTrial.valid && calTrial.capturePeak >= 0.03) {
              calibrationAccepted = true;
              break;
            }

            // Signal either failed a non-clipping check ('no-signal', 'excessive-noise', 'low-correlation', 'out-of-range')
            // or was a valid but ultra-low peak (< 0.03). Safely step up digital probe gain toward MAX_GAIN (0.50).
            const nextG = clampCalGain(calGain * 1.65);
            if (nextG > calGain + 0.002 && attempt < 5) {
              calGain = nextG;
              continue;
            }

            // Could not converge within safe digital generator range: produce detailed root-cause diagnosis
            const bestCorr = Math.max(...calibrationAttempts.map((a) => a.correlation), 0);
            const bestPeak = Math.max(...calibrationAttempts.map((a) => a.peak), 0);
            const lastAttempt = calibrationAttempts[calibrationAttempts.length - 1];

            if (bestCorr >= 0.55 && bestPeak >= 0.008) {
              calSuspectedCause = 'weak-signal-needs-safe-gain';
              calSuggestedSafeGain = Math.min(0.65, Number((calGain * 1.35).toFixed(2)));
              calFailReason = `El impulso sí llega (r máx=${bestCorr.toFixed(3)}, pico máx=${bestPeak.toFixed(4)}), pero su amplitud/SNR activa (${lastAttempt?.activeSnrDb?.toFixed(1) ?? 'N/D'} dB) resulta insuficiente incluso con ganancia digital ${calGain.toFixed(3)}.`;
            } else if (!calOutputSinkApplied || selectedOutId === 'default') {
              calSuspectedCause = 'output-sink-default';
              calFailReason = `Sin retorno correlacionado (r máx=${bestCorr.toFixed(3)}, pico máx=${bestPeak.toFixed(4)}). Salida actual "${selectedOutLabel}" (sink="${calEffectiveSinkId}", sinkAplicado=${String(calOutputSinkApplied)}): la señal puede estar saliendo por otro dispositivo.`;
            } else if (preflight.noiseFloor.rms >= 0.003) {
              calSuspectedCause = 'excessive-background-noise';
              calFailReason = `Ruido ambiente/eléctrico elevado frente al retorno medido (RMS ruido=${preflight.noiseFloor.rms.toFixed(4)}, SNR activa=${lastAttempt?.activeSnrDb?.toFixed(1) ?? 'N/D'} dB, r=${bestCorr.toFixed(3)}).`;
            } else {
              calSuspectedCause = 'no-return-or-routing';
              calFailReason =
                calTrial.invalidDetail ??
                `No se detectó retorno físico válido en Entrada ${inputChannelIndex + 1} desde Main Out ${outputChannelIndex + 1}/L (pico=${bestPeak.toFixed(4)}, SNR activa=${lastAttempt?.activeSnrDb?.toFixed(1) ?? 'N/D'} dB, r=${bestCorr.toFixed(3)}).`;
            }
            break;
          }

          if (!calibrationAccepted) {
            calStatus = 'RECHAZADA';
            calRejectionReason = calFailReason ?? 'La calibración inicial no convergió.';
            calChecklist = buildCalibrationChecklist(calSuspectedCause, {
              inputChannelIndex,
              outputChannelIndex,
              selectedInLabel: selectedIn.label,
              selectedOutLabel,
              lastAttempt: calibrationAttempts[calibrationAttempts.length - 1] ?? null,
            });
            throw new Error(calRejectionReason);
          }

          calStatus = 'APROBADA';
          calSuspectedCause = 'none';
          calRejectionReason = null;
          calibratedGain = calGain;
        }

        // ============================================================
        // 3. EXECUTE 3 CONTROLLED COMPARATIVE CYCLES
        // ============================================================
        for (let bIdx = 0; bIdx < schedule.length && !limitationDetected; bIdx++) {
          this.assertNotAborted();
          const step = schedule[bIdx];
          currentCycleIndex = step.cycleIndex;
          currentBlockIndex = bIdx + 1;
          currentProfileInRun = step.targetProfile;

          let prevCtxIdForBlock: string | null = getLogicalAudioContextId(boundSession.ctx);
          if (step.requiresRebuild) {
            const rebuildRes = await rebuildAndRebind(
              step.targetProfile,
              `Ciclo ${step.cycleIndex}/${cycleCount} · Reconstruyendo AudioContext para ${step.targetProfile.toUpperCase()} conservando stream`
            );
            if (!rebuildRes.ok) {
              limitationDetected = true;
              limitationReason = rebuildRes.limitationMsg;
              pushWarning(limitationReason ?? 'Limitación detectada durante reconstrucción');
              break;
            }
            prevCtxIdForBlock = rebuildRes.previousCtxId;
          } else {
            prevCtxIdForBlock = null;
          }

          this.assertNotAborted();

          // Inspect constructor latencyHint & live state of the bound context BEFORE capturing
          const activeCtx = boundSession.ctx;
          const activeCtxId = getLogicalAudioContextId(activeCtx);
          const reinitNow = controller.getControlledReinitStatus();
          const expectedHint = resolvePerformanceProfile(step.targetProfile).audioContextLatencyHint;
          const ctorHint =
            reinitNow.lastConstructorOptions?.passedLatencyHint ?? reinitNow.appliedLatencyHint;
          const usedCtorFallback =
            reinitNow.lastConstructorOptions?.usedFallbackWithoutOptions ?? false;
          const ctorHintVerified = ctorHint === expectedHint && !usedCtorFallback;

          currentCtxLogicalId = activeCtxId;
          currentHintPassed = ctorHint;
          currentStreamLive = boundSession.isStreamLive();

          if (!ctorHintVerified) {
            limitationDetected = true;
            limitationReason = `Bloque ${step.blockId}: no se pudo confirmar que AudioContext recibiera latencyHint="${expectedHint}" (registrado="${ctorHint ?? 'null'}").`;
            pushWarning(limitationReason);
            break;
          }

          activePhase = 'stabilizing';
          emitProgress({
            phase: 'stabilizing',
            phaseLabel: `Ciclo ${step.cycleIndex} · ${step.blockId} (${step.targetProfile.toUpperCase()}) · estabilización ${stabilizationWindowMs} ms y ${trialsPerBlock} capturas`,
          });

          const blockReport: PhysicalLoopbackReport = await boundSession.runRound({
            experimentMode: 'test-g-profile-comparison',
            roundIndex: bIdx + 1,
            totalRounds: schedule.length,
            trialCount: trialsPerBlock,
            outputGain: calibratedGain!,
            probeDurationMs: options.probeDurationMs,
            captureWindowMs: options.captureWindowMs,
            interTrialPauseMs: options.interTrialPauseMs,
            runStabilizationDiscard: true,
            stabilizationWindowMs,
            inputChannelIndex,
            outputChannelIndex,
            performanceProfile: step.targetProfile,
            requestedLatencyHint: expectedHint,
            appliedLatencyHint: reinitNow.appliedLatencyHint,
            audioBackend: controller.getDiagnostics().audioEngine.backend,
            safetyCheck: () => {
              const s = controller.checkSafety();
              return s.safe ? { safe: true } : { safe: false, reason: s.reasons[0] };
            },
            onProgress: (p) => {
              if (p.phase === 'measuring') {
                activePhase = 'measuring-block';
                emitProgress({
                  phase: 'measuring-block',
                  phaseLabel: `Ciclo ${step.cycleIndex} · ${step.blockId} (${step.targetProfile.toUpperCase()}) · toma ${Math.min(p.totalTrials, Math.max(1, p.currentTrialIndex))}/${p.totalTrials}`,
                  trialIndex: p.currentTrialIndex,
                  totalTrials: p.totalTrials,
                });
              }
            },
          });

          const rawTrack = boundSession.stream.getAudioTracks?.()[0];
          const trackSettings = rawTrack?.getSettings?.();
          const liveTrackSampleRate =
            typeof trackSettings?.sampleRate === 'number' && Number.isFinite(trackSettings.sampleRate)
              ? trackSettings.sampleRate
              : blockReport.apiEstimate.reportedInputSampleRate;

          const trialRecords: ControlledProfileTrialRecord[] = (
            blockReport.measurement?.trials ?? []
          ).map((t) => {
            const uniqueTrialId = `${step.blockId}-T${t.trialIndex}-${trialSeqInRun++}`;
            return {
              trialId: t.trialId ?? uniqueTrialId,
              cycleIndex: step.cycleIndex,
              blockId: step.blockId,
              trialIndex: t.trialIndex,
              timestampIso: t.measuredAtIso ?? blockReport.measuredAtIso,
              audioContextLogicalId: activeCtxId,
              streamId: boundSession?.streamId ?? blockReport.inputStreamInfo.streamId,
              requestedProfile: step.targetProfile,
              latencyHintPassedToConstructor: ctorHint,
              appliedLatencyHint: reinitNow.appliedLatencyHint,
              usedConstructorFallbackWithoutOptions: usedCtorFallback,
              baseLatencyMs: blockReport.apiEstimate.baseLatencyMs,
              outputLatencyMs: blockReport.apiEstimate.outputLatencyMs,
              outputLatencySource: blockReport.apiEstimate.outputLatencySource,
              contextSampleRate: blockReport.sampleRate,
              trackSampleRate: liveTrackSampleRate,
              correlation: t.correlation,
              peakPosition: {
                integerLagSamples: t.integerLagSamples,
                fractionalLagSamples: t.fractionalLagSamples,
              },
              roundTripSamples: t.roundTripSamples,
              roundTripMs: t.roundTripMs,
              emitStartFrame: t.emitStartFrame ?? null,
              capturePeak: t.capturePeak,
              captureRms: t.captureRms,
              valid: t.valid,
              invalidReason: t.invalidReason,
              invalidDetail: t.invalidDetail,
            };
          });

          allTrials.push(...trialRecords);

          const validTrialValues = trialRecords
            .filter((t) => t.valid && Number.isFinite(t.roundTripMs))
            .map((t) => t.roundTripMs);
          const blockStats = computeStatsFromValues(validTrialValues);

          const blockRecord: ControlledProfileBlockRecord = {
            blockId: step.blockId,
            cycleIndex: step.cycleIndex,
            orderInCycle: step.orderInCycle,
            cycleOrderLabel: step.cycleOrderLabel,
            isReturnReproducibilityCheck: step.isReturnReproducibilityCheck,
            profile: step.targetProfile,
            expectedLatencyHint: expectedHint,
            constructorLatencyHintVerified: ctorHintVerified,
            latencyHintPassedToConstructor: ctorHint,
            appliedLatencyHint: reinitNow.appliedLatencyHint,
            usedConstructorFallbackWithoutOptions: usedCtorFallback,
            rebuiltBeforeBlock: step.requiresRebuild,
            previousAudioContextLogicalId: prevCtxIdForBlock,
            audioContextLogicalId: activeCtxId,
            audioContextState: blockReport.contextState,
            audioBackend: blockReport.audioBackend,
            streamId: boundSession.streamId,
            streamPreservedAcrossRebuild:
              Boolean(boundSession.streamId) &&
              boundSession.streamId === initialStreamId &&
              boundSession.isStreamLive(),
            trackReadyState: rawTrack?.readyState ?? blockReport.inputStreamInfo.trackReadyState,
            contextSampleRate: blockReport.sampleRate,
            trackSampleRate: liveTrackSampleRate,
            baseLatencyMs: blockReport.apiEstimate.baseLatencyMs,
            outputLatencyMs: blockReport.apiEstimate.outputLatencyMs,
            outputLatencySource: blockReport.apiEstimate.outputLatencySource,
            stabilizationRequestedMs: blockReport.stabilization.requestedMs,
            stabilizationDiscardedSamples: blockReport.stabilization.discardedSamples,
            stabilizationConfirmed: blockReport.stabilization.confirmed,
            validTrialCount: validTrialValues.length,
            requestedTrialCount: trialsPerBlock,
            meanRtlMs: blockStats.mean,
            medianRtlMs: blockStats.median,
            minRtlMs: blockStats.min,
            maxRtlMs: blockStats.max,
            stdDevRtlMs: blockStats.stdDev,
            rangeRtlMs: blockStats.range,
            trials: trialRecords,
            warnings: [...blockReport.warnings],
            error: blockReport.error,
          };

          blocks.push(blockRecord);
          for (const bw of blockReport.warnings) pushWarning(bw);
          if (blockReport.error) {
            pushWarning(`${step.blockId}: ${blockReport.error}`);
          }

          if (bIdx + 1 < schedule.length && interBlockPauseMs > 0) {
            await this.sleepCancellable(interBlockPauseMs);
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? 'Error en Prueba G.');
      if (!this.aborted) {
        pushError(msg);
      }
    } finally {
      // ============================================================
      // 4. GUARANTEED RESTORATION & INTEGRITY CHECK (ALWAYS RUNS)
      // ============================================================
      this.activeTester = null;
      this.activeSleepReject = null;

      if (boundSession && !boundSession.isReleased()) {
        boundSession.release();
      }
      tester?.dispose();
      tester = null;

      activePhase = 'restoring';
      try {
        emitProgress({
          phase: 'restoring',
          phaseLabel: `Restaurando perfil inicial (${initialProfile.toUpperCase()}) y verificando integridad`,
        });
      } catch {
        // ignore progress listener errors during cleanup
      }

      const preRestoreReinit = controller.getControlledReinitStatus();
      const expectedInitialHint =
        resolvePerformanceProfile(initialProfile).audioContextLatencyHint;
      const needsRestoreRebuild =
        typeof controller.reconstructAudioContextControlled === 'function' &&
        (controller.getPerformanceProfile() !== initialProfile ||
          preRestoreReinit.appliedLatencyHint !== expectedInitialHint ||
          preRestoreReinit.requiresControlledReinit);

      if (needsRestoreRebuild) {
        try {
          const safetyNow = controller.checkSafety();
          if (safetyNow.transportState === 'STOP' && !safetyNow.recordingActive) {
            const restoreRes = await controller.reconstructAudioContextControlled!({
              reason: 'profile-latency-hint',
              targetProfile: initialProfile,
            });
            totalRebuildsExecuted += restoreRes.rebuilt ? 1 : 0;
          } else {
            await controller.setPerformanceProfile(initialProfile);
          }
        } catch (restoreErr) {
          pushError(
            `Error restaurando perfil inicial (${initialProfile}): ${restoreErr instanceof Error ? restoreErr.message : String(restoreErr)}`
          );
        }
      } else if (controller.getPerformanceProfile() !== initialProfile) {
        try {
          await controller.setPerformanceProfile(initialProfile);
        } catch {
          // ignore
        }
      }

      this.active = false;
    }

    // Integrity check
    activePhase = 'integrity-check';
    const finalCtx = await controller.getMainAudioContext();
    const finalCtxId = getLogicalAudioContextId(finalCtx);
    const finalCtxState: AudioContextState | 'uninitialized' =
      (finalCtx?.state as AudioContextState | undefined) ?? 'uninitialized';
    const finalDiag = controller.getDiagnostics();
    const finalSafety = controller.checkSafety();
    const finalReinit = controller.getControlledReinitStatus();
    const finalProfile = controller.getPerformanceProfile();
    const sharedMgr = controller.getSharedMediaStreamManager?.();
    const managedStreams = sharedMgr?.listManagedStreams() ?? [];
    const testerConsumersRemaining = managedStreams.reduce((sum, entry) => {
      let c = 0;
      for (const cid of entry.consumers.keys()) {
        if (cid.includes('loopback-tester')) c += 1;
      }
      return sum + c;
    }, 0);
    const afterStreamIds = controller.getEngineOpenStreamIds?.()
      ? [...controller.getEngineOpenStreamIds()]
      : [];
    const unexpectedStreamsCount = Math.max(
      0,
      afterStreamIds.filter((id) => !baselineEngineStreamIds.includes(id)).length +
        managedStreams.filter((m) => m.ownerRole === 'loopback-tester').length
    );

    const trackedSharedEntry = initialStreamId
      ? managedStreams.find((m) => m.streamId === initialStreamId)
      : undefined;
    const sharedStreamLive = trackedSharedEntry
      ? isMediaStreamLive(trackedSharedEntry.stream)
      : initialStreamId !== null
        ? afterStreamIds.includes(initialStreamId)
        : managedStreams.some((m) => m.ownerRole === 'audio-engine' && isMediaStreamLive(m.stream));

    const initialProfileRestored = finalProfile === initialProfile;
    const noPendingRebuilds =
      !finalReinit.requiresControlledReinit &&
      !finalDiag.audioEngine.latencyBreakdown.latencyHintRebuildPending;
    const sampleRatePreserved =
      Math.abs((finalCtx?.sampleRate ?? finalDiag.audioEngine.deviceSampleRate) - initialSampleRate) <= 1;
    const temporaryNodesDisconnected = boundSession ? boundSession.isReleased() : true;

    const integrityChecks = [
      {
        id: 'ctx-running',
        label: 'AudioContext principal running',
        passed: Boolean(finalCtx && finalCtxState === 'running'),
        detail: `${finalCtxId} estado="${finalCtxState}"`,
      },
      {
        id: 'stream-live',
        label: 'MediaStream compartido live',
        passed: initialStreamId ? sharedStreamLive : true,
        detail: initialStreamId
          ? `Stream ${initialStreamId} live=${String(sharedStreamLive)}`
          : 'Sin stream compartido abierto en esta corrida.',
      },
      {
        id: 'no-extra-streams',
        label: 'Cero streams inesperados',
        passed: unexpectedStreamsCount === 0,
        detail: `Streams extra/huérfanos detectados=${unexpectedStreamsCount}`,
      },
      {
        id: 'zero-tester-consumers',
        label: 'Cero consumidores residuales del tester',
        passed: testerConsumersRemaining === 0,
        detail: `Consumidores tester restantes=${testerConsumersRemaining}`,
      },
      {
        id: 'nodes-disconnected',
        label: 'Nodos temporales desconectados',
        passed: temporaryNodesDisconnected,
        detail: temporaryNodesDisconnected
          ? 'Sesión de nodos temporales liberada.'
          : 'Nodos temporales no confirmaron liberación.',
      },
      {
        id: 'safety-state',
        label: 'Transporte STOP / MON OFF / AUX OFF',
        passed:
          finalSafety.transportState === 'STOP' &&
          finalSafety.activeMonitorChannels.length === 0 &&
          !finalSafety.auxLoopbackActive,
        detail: `Transporte=${finalSafety.transportState}, MON activos=${finalSafety.activeMonitorChannels.length}, AUX=${String(finalSafety.auxLoopbackActive)}`,
      },
      {
        id: 'sample-rate-preserved',
        label: 'Sample rate conservado',
        passed: sampleRatePreserved,
        detail: `Inicial ${initialSampleRate} Hz → Final ${finalCtx?.sampleRate ?? finalDiag.audioEngine.deviceSampleRate} Hz`,
      },
      {
        id: 'profile-restored',
        label: 'Perfil inicial restaurado y sin rebuild pendiente',
        passed: initialProfileRestored && noPendingRebuilds,
        detail: `Inicial=${initialProfile} → Final=${finalProfile} (hint=${finalReinit.appliedLatencyHint ?? 'null'}, pending=${String(!noPendingRebuilds)})`,
      },
    ];

    const integrity: ControlledComparisonIntegrityResult = {
      passed: integrityChecks.every((c) => c.passed),
      initialProfileRestored,
      finalProfile,
      finalAudioContextLogicalId: finalCtxId,
      finalAudioContextState: finalCtxState,
      sharedStreamLive,
      sharedStreamId: initialStreamId,
      unexpectedStreamsCount,
      testerConsumersRemaining,
      temporaryNodesDisconnected,
      transportStop: finalSafety.transportState === 'STOP',
      monitorsOff: finalSafety.activeMonitorChannels.length === 0,
      auxLoopbackOff: !finalSafety.auxLoopbackActive,
      sampleRatePreserved,
      noPendingRebuilds,
      checks: integrityChecks,
    };

    // Build per-cycle comparative pairings
    const cycles: CycleComparisonRecord[] = [];
    for (let c = 1; c <= cycleCount; c++) {
      const cBlocks = blocks.filter((b) => b.cycleIndex === c);
      const bMain = cBlocks.find((b) => b.profile === 'balanced' && !b.isReturnReproducibilityCheck);
      const lMain = cBlocks.find((b) => b.profile === 'low-latency');
      const bReturn = cBlocks.find((b) => b.profile === 'balanced' && b.isReturnReproducibilityCheck);
      if (!bMain && !lMain) continue;

      const bMean = bMain?.meanRtlMs ?? null;
      const lMean = lMain?.meanRtlMs ?? null;
      const diffMs = bMean !== null && lMean !== null ? lMean - bMean : null;
      const percentDiff =
        diffMs !== null && bMean !== null && bMean > 0 ? (diffMs / bMean) * 100 : null;
      const returnReproducibilityDiffMs =
        bReturn?.meanRtlMs !== null &&
        bReturn?.meanRtlMs !== undefined &&
        bMean !== null
          ? bReturn.meanRtlMs - bMean
          : null;

      cycles.push({
        cycleIndex: c,
        orderLabel: bMain?.cycleOrderLabel ?? lMain?.cycleOrderLabel ?? 'B → L',
        balancedBlockId: bMain?.blockId ?? `C${c}-B`,
        lowLatencyBlockId: lMain?.blockId ?? `C${c}-L`,
        returnBalancedBlockId: bReturn?.blockId ?? null,
        balancedMeanMs: bMean,
        lowLatencyMeanMs: lMean,
        returnBalancedMeanMs: bReturn?.meanRtlMs ?? null,
        diffMs,
        percentDiff,
        returnReproducibilityDiffMs,
      });
    }

    const balancedStats = summarizeProfileAggregate('balanced', blocks);
    const lowLatencyStats = summarizeProfileAggregate('low-latency', blocks);
    const varianceDecomposition = buildVarianceDecomposition({
      blocks,
      cycles,
      balancedStats,
      lowLatencyStats,
    });

    const lastCalAttempt =
      calibrationAttempts.length > 0
        ? calibrationAttempts[calibrationAttempts.length - 1]
        : null;
    const bestCalAttempt =
      calibrationAttempts.find((a) => a.valid) ?? lastCalAttempt;

    const routingWarnings: string[] = [];
    if (selectedOutId === 'default' || !calOutputSinkApplied) {
      routingWarnings.push(
        `La salida de audio usa "${selectedOutLabel}" (sink="${calEffectiveSinkId}", outputSinkApplied=${String(calOutputSinkApplied)}); si AudioBox GO no es el dispositivo predeterminado del SO, la señal no llegará al loopback.`
      );
    }
    if (!calSharedStreamMatchesInput) {
      routingWarnings.push(
        `El stream compartido no pudo emparejarse estrictamente con "${selectedIn.label}" (deviceId=${selectedIn.deviceId}).`
      );
    }
    if (!calHadInputSignalBus && calibrationAttempts.length > 0) {
      routingWarnings.push('El procesador de captura reportó ausencia de bus de entrada activo.');
    }

    const routingVerification: CalibrationRoutingVerification = {
      generatorOutputChannel: outputChannelIndex + 1,
      generatorOutputLabel:
        outputChannelIndex === 0 ? 'Main Out 1/L (ch 1)' : `Salida física ch ${outputChannelIndex + 1}`,
      outputDeviceId: selectedOutId,
      outputDeviceLabel: selectedOutLabel,
      effectiveSinkId: calEffectiveSinkId,
      outputSinkApplied: calOutputSinkApplied,
      usingDefaultSystemOutput: selectedOutId === 'default' || !calOutputSinkApplied,
      captureInputChannel: inputChannelIndex + 1,
      captureInputLabel:
        inputChannelIndex === 0 ? 'Entrada 1 Mic/Line (ch 1)' : `Entrada ch ${inputChannelIndex + 1}`,
      inputDeviceId: selectedIn.deviceId,
      inputDeviceLabel: selectedIn.label,
      sharedStreamId: initialStreamId,
      sharedStreamMatchesSelectedInput: calSharedStreamMatchesInput,
      inputChannelCount: calInputChannelCount,
      hadInputSignalBus: calHadInputSignalBus,
      trackSampleRate: calTrackSampleRate,
      contextSampleRate: initialSampleRate,
      digitalVsAnalogNote:
        'La ganancia del generador (0.06–0.50) controla solo el nivel digital enviado al DAC; el nivel analógico recibido depende además de la perilla Main Out, la perilla Mix y el preamplificador de la Entrada 1 en la AudioBox GO.',
      verified:
        calStatus === 'APROBADA' ||
        (calHadInputSignalBus && calSharedStreamMatchesInput && outputChannelIndex === 0),
      warnings: routingWarnings,
    };

    const calibrationDiagnostic: CalibrationDiagnosticReport = {
      status: calStatus,
      signalReceived: bestCalAttempt ? bestCalAttempt.peak >= 0.008 : false,
      signalRms: bestCalAttempt ? bestCalAttempt.signalRms : null,
      signalActiveRms: bestCalAttempt ? bestCalAttempt.signalActiveRms : null,
      noiseFloorRms: calNoiseFloorRms,
      noiseFloorPeak: calNoiseFloorPeak,
      peak: bestCalAttempt ? bestCalAttempt.peak : calNoiseFloorPeak,
      truePeak: bestCalAttempt ? bestCalAttempt.truePeak : calNoiseFloorPeak,
      minLevel: bestCalAttempt ? bestCalAttempt.minLevel : calNoiseFloorMin,
      maxLevel: bestCalAttempt ? bestCalAttempt.maxLevel : calNoiseFloorMax,
      snrDb: bestCalAttempt ? bestCalAttempt.snrDb : null,
      activeSnrDb: bestCalAttempt ? bestCalAttempt.activeSnrDb : null,
      requiredMinSnrDb: bestCalAttempt?.requiredMinSnrDb ?? 6.0,
      requiredMinPeakVsNoise:
        calNoiseFloorPeak !== null && calNoiseFloorPeak > 0.002
          ? Number((calNoiseFloorPeak * 1.8).toFixed(4))
          : 0.008,
      requiredMinCorrelation: bestCalAttempt?.requiredMinCorrelation ?? 0.55,
      requestedGain: bestCalAttempt ? bestCalAttempt.requestedGain : null,
      appliedGain: calibratedGain ?? bestCalAttempt?.appliedGain ?? null,
      validSampleCount: bestCalAttempt?.validSampleCount ?? calNoiseSampleCount,
      discardedSamples: calStabilDiscardedSamples,
      actualCaptureSampleRate: bestCalAttempt?.captureSampleRate ?? calTrackSampleRate ?? initialSampleRate,
      inputChannelUsed: `ch ${inputChannelIndex + 1} (${selectedIn.label})`,
      generatedSignalState:
        bestCalAttempt?.generatedSignalState ??
        (calStatus === 'NO_EJECUTADA' ? 'not-emitted' : 'emitted-preflight-aborted'),
      physicalOutputState: `${selectedOutLabel} · Main Out ${outputChannelIndex + 1}/L · sink=${calEffectiveSinkId} (${calOutputSinkApplied ? 'aplicado' : 'predeterminado/no aplicado'})`,
      correlation: bestCalAttempt ? bestCalAttempt.correlation : null,
      clipped: calibrationAttempts.some((a) => a.clipped),
      rejectionReason: calRejectionReason ?? (errors[0] ?? null),
      suspectedCauseCategory: calSuspectedCause,
      suggestedSafeGain: calSuggestedSafeGain,
      actionableChecklist: calChecklist,
      routingVerification,
      attempts: calibrationAttempts,
    };

    const evalOutcome = evaluateVerdict({
      abortedByUser: this.aborted,
      limitationDetected,
      limitationReason,
      calibrationDiagnostic,
      cycles,
      balancedStats,
      lowLatencyStats,
      variance: varianceDecomposition,
    });

    // Audit capture independence (Requirement 3)
    const distinctIds = new Set(allTrials.map((t) => t.trialId));
    let monotonicFrames = true;
    const lastFrameByCtx = new Map<string, number>();
    for (const t of allTrials) {
      if (t.emitStartFrame !== null) {
        const prev = lastFrameByCtx.get(t.audioContextLogicalId);
        if (prev !== undefined && t.emitStartFrame <= prev) {
          monotonicFrames = false;
          break;
        }
        lastFrameByCtx.set(t.audioContextLogicalId, t.emitStartFrame);
      }
    }
    const validRtls = allTrials.filter((t) => t.valid).map((t) => t.roundTripMs);
    const distinctFullFloats = new Set(validRtls.map((v) => v.toFixed(6)));
    const identicalRoundTripMsAcrossTrials =
      validRtls.length >= 2 && distinctFullFloats.size === 1;

    const distinctAudioContextIds = Array.from(
      new Set([
        initialCtxLogicalId,
        ...blocks.map((b) => b.audioContextLogicalId),
        finalCtxId,
      ])
    );
    const distinctStreamIds = Array.from(
      new Set(
        blocks
          .map((b) => b.streamId)
          .filter((s): s is string => typeof s === 'string' && s.length > 0)
      )
    );

    const captureIndependenceAudit = {
      allTrialIdsUnique: distinctIds.size === allTrials.length,
      totalRecordedTrials: allTrials.length,
      distinctTrialIds: distinctIds.size,
      monotonicallyIncreasingFramesPerContext: monotonicFrames,
      identicalRoundTripMsAcrossTrials,
      explanation: identicalRoundTripMsAcrossTrials
        ? `Todas las ${validRtls.length} tomas válidas registraron ${validRtls[0]?.toFixed(4)} ms con frames de emisión estrictamente crecientes (${monotonicFrames ? 'verificado' : 'no verificado'}). En hardware USB/WASAPI sin deriva entre bloques, el retardo entero del ring buffer permanece bloqueado a la fase del reloj.`
        : `Se observaron ${distinctFullFloats.size} valores sub-muestra distintos entre ${validRtls.length} capturas válidas, cada una en un startFrame independiente (${monotonicFrames ? 'estrictamente creciente por AudioContext' : 'revisar frames'}).`,
    };

    const completedPhase: ControlledComparisonPhaseId = this.aborted
      ? 'aborted'
      : limitationDetected
        ? 'limitation'
        : errors.length > 0 && evalOutcome.verdict === 'INVÁLIDO'
          ? 'failed'
          : 'completed';
    activePhase = completedPhase;
    emitProgress({
      phase: completedPhase,
      phaseLabel: evalOutcome.headline,
    });

    return {
      runId,
      title: 'G. COMPARACIÓN FÍSICA CONTROLADA DE PERFILES (BALANCED vs LOW LATENCY)',
      startedAtIso,
      completedAtIso: new Date().toISOString(),
      durationMs: Math.max(0, Date.now() - startedMs),
      verdict: evalOutcome.verdict,
      conclusionHeadline: evalOutcome.headline,
      conclusionDetail: evalOutcome.detail,
      limitationDetected,
      limitationReason,
      abortedByUser: this.aborted,
      abortReason: this.aborted ? this.abortReason : null,
      hardwareContext: {
        inputDeviceId: selectedIn.deviceId,
        inputDeviceLabel: selectedIn.label,
        outputDeviceId: selectedOutId,
        outputDeviceLabel: selectedOutLabel,
        audioBoxDetected: audioBoxAvailable,
        initialProfile,
        initialAudioContextLogicalId: initialCtxLogicalId,
        sampleRateHz: initialSampleRate,
        audioBackend: initialBackend,
        sharedStreamId: initialStreamId,
        streamAcquisitionMode: acquisitionMode,
        calibratedGain,
        totalRebuildsExecuted,
        distinctAudioContextIds,
        distinctStreamIds,
        sharedStreamPreservedAcrossAllRebuilds:
          distinctStreamIds.length <= 1 && (!limitationDetected || sharedStreamLive),
        extraStreamsOpenedDuringTest: unexpectedStreamsCount,
      },
      calibrationDiagnostic,
      blocks,
      trials: allTrials,
      profileStats: {
        balanced: balancedStats,
        lowLatency: lowLatencyStats,
      },
      cycles,
      varianceDecomposition,
      captureIndependenceAudit,
      integrity,
      warnings,
      errors,
    };
  }
}

function buildCalibrationChecklist(
  cause: CalibrationSuspectedCause,
  ctx: {
    inputChannelIndex: number;
    outputChannelIndex: number;
    selectedInLabel: string;
    selectedOutLabel: string;
    lastAttempt: CalibrationAttemptRecord | null;
  }
): string[] {
  const chIn = ctx.inputChannelIndex + 1;
  const chOut = ctx.outputChannelIndex + 1;
  switch (cause) {
    case 'weak-signal-needs-safe-gain':
      return [
        `El impulso de prueba llegó correlacionado (r=${ctx.lastAttempt?.correlation.toFixed(3) ?? 'N/D'}), pero con amplitud baja (pico=${ctx.lastAttempt?.peak.toFixed(4) ?? 'N/D'}).`,
        `Subí moderadamente la perilla Main Out o la ganancia de Entrada ${chIn} en la AudioBox GO (sin encender LED rojo de clip).`,
        'Mantené la perilla Mixer en Playback y MON en OFF.',
      ];
    case 'output-sink-default':
      return [
        `Verificá que la salida seleccionada en Windows / navegador sea "Speakers (PreSonus AudioBox GO)" (actual: ${ctx.selectedOutLabel}).`,
        `Confirmá que el cable TRS/TS esté conectado desde Main Out ${chOut}/L hacia Entrada ${chIn} Mic/Line.`,
      ];
    case 'excessive-background-noise':
      return [
        `El piso de ruido (${ctx.lastAttempt?.noiseFloorRms.toFixed(4) ?? 'N/D'}) impide superar el umbral SNR mínimo (${ctx.lastAttempt?.requiredMinSnrDb.toFixed(1) ?? '6.0'} dB).`,
        'Girando la perilla Mixer hacia Playback evitás ruido/bucle del micrófono de sala; mantené la ganancia de entrada moderada (9–11 hs).',
      ];
    case 'input-clipping':
      return [
        'Se detectó saturación (>= 0.985) en la captura incluso al nivel mínimo del generador.',
        `Bajá la ganancia de Entrada ${chIn} y/o la perilla Main Out en la AudioBox GO.`,
      ];
    case 'feedback-or-mix-knob':
      return [
        'Se detectaron múltiples picos de correlación (posible bucle directo o tono periódico).',
        'Confirmá MON OFF, AUX loopback desactivado y perilla Mixer en Playback.',
      ];
    case 'precondition-or-stream':
      return [
        'Confirmá AudioContext en estado running, transporte en STOP y stream compartido vivo en AudioEngine.',
      ];
    case 'no-return-or-routing':
    default:
      return [
        `Verificá el cable físico TRS/TS entre Main Out ${chOut}/L y Entrada ${chIn} de "${ctx.selectedInLabel}".`,
        `Confirmá que la perilla Main Out no esté al mínimo, la ganancia de Entrada ${chIn} esté abierta (~10–12 hs) y salida en "${ctx.selectedOutLabel}".`,
        'Verificá botón 48V apagado y perilla Mixer en Playback.',
      ];
  }
}

export function formatControlledProfileComparisonSummary(
  report: ControlledProfileComparisonReport
): string {
  const b = report.profileStats.balanced;
  const l = report.profileStats.lowLatency;
  const diff = report.varianceDecomposition.betweenProfileDifference;
  const wv = report.varianceDecomposition.withinCycleVariability;
  const rv = report.varianceDecomposition.betweenRebuildVariability;
  const cd = report.calibrationDiagnostic;

  const fmt = (v: number | null | undefined, digits = 2) =>
    typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(digits)} ms` : 'N/D';
  const fmtNum = (v: number | null | undefined, digits = 4) =>
    typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : 'N/D';

  const lines: string[] = [
    `=== ${report.title} ===`,
    `Veredicto: ${report.verdict} — ${report.conclusionHeadline}`,
    `Detalle: ${report.conclusionDetail}`,
    `Hardware: ${report.hardwareContext.inputDeviceLabel} -> ${report.hardwareContext.outputDeviceLabel} @ ${report.hardwareContext.sampleRateHz} Hz (${report.hardwareContext.audioBackend})`,
    `Stream compartido: ${report.hardwareContext.sharedStreamId ?? 'N/D'} (${report.hardwareContext.streamAcquisitionMode}) · Preservado=${String(report.hardwareContext.sharedStreamPreservedAcrossAllRebuilds)} · Reconstrucciones=${report.hardwareContext.totalRebuildsExecuted}`,
    '',
    '--- Diagnóstico de Señal de Loopback (Calibración) ---',
    `Estado: ${cd?.status ?? 'N/D'} · Señal recibida: ${cd?.signalReceived ? 'SÍ' : 'NO'} · Clipping: ${cd?.clipped ? 'SÍ' : 'NO'} · Intentos: ${cd?.attempts.length ?? 0}`,
    `Nivel señal: RMS=${fmtNum(cd?.signalRms)} · RMS activa=${fmtNum(cd?.signalActiveRms)} · Pico=${fmtNum(cd?.peak)} · TruePeak=${fmtNum(cd?.truePeak)} · Min/Max=[${fmtNum(cd?.minLevel)}, ${fmtNum(cd?.maxLevel)}]`,
    `Ruido de fondo: RMS=${fmtNum(cd?.noiseFloorRms)} · Pico=${fmtNum(cd?.noiseFloorPeak)} · SNR activa=${cd?.activeSnrDb !== null && cd?.activeSnrDb !== undefined ? `${cd.activeSnrDb.toFixed(2)} dB` : 'N/D'} (req >= ${cd?.requiredMinSnrDb?.toFixed(1) ?? '6.0'} dB) · r=${cd?.correlation !== null && cd?.correlation !== undefined ? cd.correlation.toFixed(3) : 'N/D'}`,
    `Ruteo: ${cd?.routingVerification.generatorOutputLabel ?? 'Main Out 1/L'} (sink=${cd?.routingVerification.effectiveSinkId ?? 'default'}) -> ${cd?.inputChannelUsed ?? 'ch 1'} @ ${cd?.actualCaptureSampleRate ?? report.hardwareContext.sampleRateHz} Hz · Muestras válidas=${cd?.validSampleCount ?? 0} (descartadas=${cd?.discardedSamples ?? 0})`,
    ...(cd?.rejectionReason ? [`Motivo rechazo: ${cd.rejectionReason}`] : []),
    '',
    '--- Estadísticas por perfil (RTL física completa, nunca dividida por 2) ---',
    `BALANCED (latencyHint="balanced"): prom=${fmt(b.meanMs)}, med=${fmt(b.medianMs)}, min=${fmt(b.minMs)}, max=${fmt(b.maxMs)}, σ=${fmt(b.stdDevMs, 3)}, rango=${fmt(b.rangeMs, 3)}, tomas válidas=${b.validTrialCount}/${b.totalTrialCount}`,
    `LOW LATENCY (latencyHint="interactive"): prom=${fmt(l.meanMs)}, med=${fmt(l.medianMs)}, min=${fmt(l.minMs)}, max=${fmt(l.maxMs)}, σ=${fmt(l.stdDevMs, 3)}, rango=${fmt(l.rangeMs, 3)}, tomas válidas=${l.validTrialCount}/${l.totalTrialCount}`,
    `Diferencia (LOW - BALANCED): ${diff.absoluteDiffMs !== null ? `${diff.absoluteDiffMs >= 0 ? '+' : ''}${diff.absoluteDiffMs.toFixed(3)} ms` : 'N/D'} (${diff.percentDiff !== null ? `${diff.percentDiff >= 0 ? '+' : ''}${diff.percentDiff.toFixed(2)}%` : 'N/D'})`,
    '',
    '--- Separación de Variabilidad ---',
    `1) Intra-ciclo (dentro de un bloque): σ combinada=${fmt(wv.pooledWithinBlockStdDevMs, 3)}, rango máx=${fmt(wv.maxWithinBlockRangeMs, 3)}`,
    `2) Entre reconstrucciones: BALANCED rango=${fmt(rv.balancedBetweenRebuildRangeMs, 3)} · LOW LATENCY rango=${fmt(rv.lowLatencyBetweenRebuildRangeMs, 3)} (máx=${fmt(rv.maxBetweenRebuildRangeMs, 3)})`,
    `3) Entre perfiles: magnitud=${fmt(diff.absMagnitudeMs, 3)}, consistente en todos los ciclos=${String(diff.consistentDirectionAcrossCycles)}`,
    '',
    '--- Ciclos ---',
    ...report.cycles.map(
      (c) =>
        `Ciclo ${c.cycleIndex} (${c.orderLabel}): BAL=${fmt(c.balancedMeanMs)} vs LOW=${fmt(c.lowLatencyMeanMs)} · Δ=${c.diffMs !== null ? `${c.diffMs >= 0 ? '+' : ''}${c.diffMs.toFixed(3)} ms` : 'N/D'}${c.returnBalancedMeanMs !== null && c.returnBalancedMeanMs !== undefined ? ` · Retorno BAL=${fmt(c.returnBalancedMeanMs)} (Δret=${c.returnReproducibilityDiffMs !== null ? `${c.returnReproducibilityDiffMs >= 0 ? '+' : ''}${c.returnReproducibilityDiffMs.toFixed(3)} ms` : 'N/D'})` : ''}`
    ),
    '',
    `Integridad final: ${report.integrity.passed ? 'OK' : 'FALLO'} · Perfil restaurado=${report.integrity.finalProfile} · Streams extra=${report.integrity.unexpectedStreamsCount} · Consumidores tester=${report.integrity.testerConsumersRemaining}`,
  ];

  return lines.join('\n');
}
