// Pure state-change recorder for playground feedback.
//
// Captures an opening snapshot, a capped chronological stream of state
// changes, an ending snapshot, and any gaps. Contains zero Solid or DOM
// imports and no audio or voice types.

import type { CaptureMode } from './windowShot';

/** Category chosen by the user for a feedback report. */
export type FeedbackKind = 'bug' | 'idea' | 'question';

/** Default cap on recorded state-change steps per session. */
export const MAX_STEPS = 2000;

/** Maximum character length retained for a fault stack trace. */
export const MAX_STACK_CHARS = 8192;

/** Snapshot of one ADL module in the playground workspace. */
export interface ModuleSnapshot {
  readonly id: string;
  readonly title: string;
  readonly builtIn: boolean;
  readonly decl: string | null;
  readonly source: string;
}

/** Snapshot of the in-tab compiler state. */
export type CompileSnapshot =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'compiled'; readonly decls: readonly string[] };

/** Snapshot of the form's current validated value. */
export type FormValueSnapshot =
  | { readonly kind: 'none' }
  | { readonly kind: 'valid'; readonly json: unknown }
  | { readonly kind: 'invalid'; readonly errors: readonly string[] };

/** Snapshot of one component loaded from the registry. */
export interface LoadedComponentSnapshot {
  readonly typeName: string;
  readonly component: string;
  readonly version: string;
  readonly store: string;
}

/** Full state snapshot captured when recording starts or ends. */
export interface PlaygroundSnapshot {
  readonly url: string;
  readonly registry: string;
  readonly userAgent: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly activeModuleId: string;
  readonly activeDecl: string | null;
  readonly compile: CompileSnapshot;
  readonly formKind: 'waiting' | 'failed' | 'form';
  readonly formValue: FormValueSnapshot;
  readonly loaded: readonly LoadedComponentSnapshot[];
  readonly refusals: readonly string[];
  readonly modules: readonly ModuleSnapshot[];
}

/** Discriminated union of the eleven recorded playground state changes. */
export type StateChange =
  | {
      readonly kind: 'module-create';
      readonly id: string;
      readonly title: string;
      readonly decl: string | null;
    }
  | {
      readonly kind: 'module-select';
      readonly fromId: string;
      readonly toId: string;
      readonly title: string;
    }
  | {
      readonly kind: 'module-reset';
      readonly id: string;
      readonly title: string;
    }
  | {
      readonly kind: 'module-delete';
      readonly id: string;
      readonly title: string;
      readonly nextId: string | null;
    }
  | {
      readonly kind: 'source-edit';
      readonly moduleId: string;
      readonly chars: number;
      readonly lines: number;
    }
  | {
      readonly kind: 'compile';
      readonly moduleId: string;
      readonly outcome: 'compiled';
      readonly decls: readonly string[];
    }
  | {
      readonly kind: 'compile';
      readonly moduleId: string;
      readonly outcome: 'failed';
      readonly message: string;
    }
  | {
      readonly kind: 'decl-select';
      readonly moduleId: string;
      readonly from: string | null;
      readonly to: string | null;
    }
  | {
      readonly kind: 'form-value';
      readonly status: 'valid';
      readonly summary: string;
    }
  | {
      readonly kind: 'form-value';
      readonly status: 'invalid';
      readonly errorCount: number;
      readonly errors: readonly string[];
    }
  | {
      readonly kind: 'registry-load';
      readonly registry: string;
      readonly types: readonly string[];
      readonly rendererKeys: readonly string[];
      readonly loaded: readonly LoadedComponentSnapshot[];
      readonly refusals: readonly string[];
    }
  | {
      readonly kind: 'screenshot';
      readonly index: number;
      readonly mode: CaptureMode;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly kind: 'fault';
      readonly source: 'error' | 'unhandledrejection';
      readonly message: string;
      readonly stack?: string;
    };

/** One state change stamped with elapsed milliseconds since recording started. */
export interface RecordedStep {
  readonly at: number;
  readonly change: StateChange;
}

/** Complete JSON-serializable feedback recording. */
export interface FeedbackRecording {
  readonly format: 1;
  readonly recorded: string;
  readonly opening: PlaygroundSnapshot;
  readonly steps: readonly RecordedStep[];
  readonly ending: PlaygroundSnapshot | null;
  readonly gaps: readonly string[];
}

/** Clock and limit overrides for createRecorder. */
export interface RecorderOptions {
  readonly nowMs?: () => number;
  readonly recordedAt?: Date;
  readonly maxSteps?: number;
}

/** Stateful recorder controller for one feedback session. */
export interface Recorder {
  record(change: StateChange): boolean;
  pause(): void;
  resume(): void;
  isPaused(): boolean;
  stepCount(): number;
  addGap(line: string): void;
  snapshot(ending?: PlaygroundSnapshot | null): FeedbackRecording;
  finish(ending: PlaygroundSnapshot): FeedbackRecording;
  elapsedMs(): number;
}

const TRUNCATION_SUFFIX = '\n…(truncated)';

/** Truncate a stack trace to at most maxChars characters. */
export function truncateStack(stack: string, maxChars: number = MAX_STACK_CHARS): string {
  if (stack.length <= maxChars) {
    return stack;
  }
  if (maxChars <= TRUNCATION_SUFFIX.length) {
    return stack.slice(0, Math.max(0, maxChars));
  }
  return stack.slice(0, maxChars - TRUNCATION_SUFFIX.length) + TRUNCATION_SUFFIX;
}

function normalizeChange(change: StateChange): StateChange {
  if (change.kind === 'fault' && change.stack !== undefined) {
    return {
      ...change,
      stack: truncateStack(change.stack, MAX_STACK_CHARS),
    };
  }
  return change;
}

function cloneSnapshot(snap: PlaygroundSnapshot): PlaygroundSnapshot {
  return {
    url: snap.url,
    registry: snap.registry,
    userAgent: snap.userAgent,
    viewport: { width: snap.viewport.width, height: snap.viewport.height },
    activeModuleId: snap.activeModuleId,
    activeDecl: snap.activeDecl,
    compile:
      snap.compile.kind === 'compiled'
        ? { kind: 'compiled', decls: [...snap.compile.decls] }
        : { ...snap.compile },
    formKind: snap.formKind,
    formValue:
      snap.formValue.kind === 'invalid'
        ? { kind: 'invalid', errors: [...snap.formValue.errors] }
        : { ...snap.formValue },
    loaded: snap.loaded.map((item) => ({ ...item })),
    refusals: [...snap.refusals],
    modules: snap.modules.map((mod) => ({ ...mod })),
  };
}

/** Create a new state-change recorder seeded with the opening snapshot. */
export function createRecorder(
  opening: PlaygroundSnapshot,
  opts: RecorderOptions = {},
): Recorder {
  const nowMs = opts.nowMs ?? (() => performance.now());
  const recorded = (opts.recordedAt ?? new Date()).toISOString();
  const maxSteps = Math.max(0, opts.maxSteps ?? MAX_STEPS);
  const startedMs = nowMs();
  const openingCopy = cloneSnapshot(opening);

  const steps: RecordedStep[] = [];
  const gaps: string[] = [];
  let paused = false;
  let capped = false;
  let endingCopy: PlaygroundSnapshot | null = null;

  const elapsedMs = (): number => Math.max(0, Math.round(nowMs() - startedMs));

  const record = (change: StateChange): boolean => {
    if (paused) {
      return false;
    }
    if (steps.length >= maxSteps) {
      if (!capped) {
        capped = true;
        gaps.push(`step cap (${maxSteps}) reached; later state changes were dropped`);
      }
      return false;
    }
    steps.push({
      at: elapsedMs(),
      change: normalizeChange(change),
    });
    return true;
  };

  const pause = (): void => {
    paused = true;
  };

  const resume = (): void => {
    paused = false;
  };

  const isPaused = (): boolean => paused;

  const stepCount = (): number => steps.length;

  const addGap = (line: string): void => {
    const trimmed = line.trim();
    if (trimmed.length > 0) {
      gaps.push(trimmed);
    }
  };

  const snapshot = (ending?: PlaygroundSnapshot | null): FeedbackRecording => {
    const chosenEnding =
      ending === undefined ? endingCopy : ending === null ? null : cloneSnapshot(ending);
    return {
      format: 1,
      recorded,
      opening: cloneSnapshot(openingCopy),
      steps: steps.map((s) => ({ at: s.at, change: s.change })),
      ending: chosenEnding === null ? null : cloneSnapshot(chosenEnding),
      gaps: [...gaps],
    };
  };

  const finish = (ending: PlaygroundSnapshot): FeedbackRecording => {
    paused = true;
    endingCopy = cloneSnapshot(ending);
    return snapshot();
  };

  return {
    record,
    pause,
    resume,
    isPaused,
    stepCount,
    addGap,
    snapshot,
    finish,
    elapsedMs,
  };
}
