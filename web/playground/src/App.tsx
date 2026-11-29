// The page: the three panes and the bar, controls that stay put.
//
//   - the source: multi-module CodeMirror 6 ADL editor, seeded with
//     the bundled samples plus user-created modules, compiled in the
//     tab by `@uireg/adl-ui/compiler`, with a declaration picker
//     whenever at least one renderable declaration exists.
//   - the form: what adl-ui's walk builds from the compiled AST,
//     with each type or `@CustomRenderer` key a registry binds drawn
//     by that registry's component (src/loader.ts).
//   - the value: the form's value, as ADL JSON, live.
//   - the bar: the registry base, and one line per loaded component
//     (src/RegistryBar.tsx).

import {
  For,
  Show,
  batch,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  untrack,
  type JSX,
} from 'solid-js';
import type { OVEditor, SolidElement, Validated } from '@uireg/adl-ui';
import { compileAdl } from '@uireg/adl-ui/compiler';
import { declChoices, type DeclChoice, type ModuleMap } from '@uireg/adl-ui/model';
import {
  customRendererKeys,
  formStateOf,
  moduleTypes,
  pickDecl,
  renderableDecls,
  type FormState,
} from './form';
import { loadComponents, type LoaderDeps } from './loader';
import {
  createCustomModule,
  deleteCustomModule,
  initialModules,
  isModifiedSample,
  isValidModuleName,
  nextModuleName,
  resetBuiltInModule,
  updateModuleDecl,
  updateModuleSource,
  type SourceModule,
} from './modules';
import { configuredRegistry, registryBase } from './registry';
import { FormPane } from './FormPane';
import { RegistryBar } from './RegistryBar';
import { SourceEditor } from './SourceEditor';
import { ValuePane } from './ValuePane';
import { FeedbackBar } from './feedback/FeedbackBar';
import { FeedbackDialog } from './feedback/FeedbackDialog';
import { ShotEditor, type RenderEditFn } from './feedback/ShotEditor';
import {
  createRecorder,
  type CompileSnapshot,
  type FeedbackKind,
  type FormValueSnapshot,
  type PlaygroundSnapshot,
  type Recorder,
  type StateChange,
} from './feedback/recording';
import {
  downloadFeedback,
  saveFeedback,
  type CapturedShot,
  type Saved,
  type SinkDeps,
} from './feedback/reportSink';
import {
  isScreenshotKey,
  takeDomScreenshot,
  type DomShotResult,
} from './feedback/screenshot';
import { hasEdit, type ShotEdit } from './feedback/shotEdit';
import {
  CAPTURE_WORDS,
  closeStream,
  grabFrame,
  onceStream,
  openStream,
  stopStream,
  wasRefused,
  type CaptureEnv,
  type CaptureMode,
} from './feedback/windowShot';
import styles from './playground.module.css';

/** Milliseconds after the last keystroke before the in-tab compiler runs. */
export const QUIET_MS = 250;

/** Injectable feedback capture, upload, and edit dependencies for tests. */
export interface FeedbackDeps {
  /** Override screenshot capture for any mode. */
  takeShot?: (mode: CaptureMode) => Promise<DomShotResult>;
  /** Override fetch and download for report submission. */
  sinkDeps?: SinkDeps;
  /** Override secure context and getDisplayMedia availability. */
  captureEnv?: CaptureEnv;
  /** Override edited screenshot PNG rendering. */
  renderEdit?: RenderEditFn;
  /** Override monotonic millisecond clock for the recorder. */
  nowMs?: () => number;
  /** Override RFC 3339 recording start timestamp. */
  recordedAt?: Date;
}

export interface AppProps {
  /** Optional loader dependencies, injected by tests. */
  loaderDeps?: LoaderDeps;
  /** Debounce delay in milliseconds after a keystroke. Defaults to QUIET_MS (250). */
  quietMs?: number;
  /** Optional feedback dependencies, injected by tests. */
  feedbackDeps?: FeedbackDeps;
}

interface TaggedValue {
  veditor: OVEditor<unknown, SolidElement>;
  value: Validated<unknown>;
}

type CompileState =
  | { kind: 'waiting' }
  | { kind: 'failed'; message: string }
  | { kind: 'compiled'; modules: ModuleMap; requested: string[] };

interface ResolveTarget {
  types: string[];
  rendererKeys: string[];
  signature: string;
}

function runCompile(text: string): CompileState {
  const result = compileAdl(text);
  if (!result.ok) {
    return { kind: 'failed', message: result.error };
  }
  return { kind: 'compiled', modules: result.modules, requested: result.requested };
}

function targetOf(modules: ModuleMap, requested: string[]): ResolveTarget {
  const types = moduleTypes(modules);
  const rendererKeys = customRendererKeys(modules, requested);
  return {
    types,
    rendererKeys,
    signature: `${types.join(',')}|${rendererKeys.join(',')}`,
  };
}

export function App(props: AppProps): JSX.Element {
  const seeded = initialModules();
  const initialFirst = seeded[0];
  const initialCompiled = runCompile(initialFirst.source);
  const initialDecl =
    initialCompiled.kind === 'compiled'
      ? pickDecl(
          renderableDecls(initialCompiled.modules, initialCompiled.requested),
          initialFirst.decl,
        )
      : initialFirst.decl;
  const initialList =
    initialDecl !== initialFirst.decl
      ? updateModuleDecl(seeded, initialFirst.id, initialDecl)
      : seeded;
  const initialTarget: ResolveTarget =
    initialCompiled.kind === 'compiled'
      ? targetOf(initialCompiled.modules, initialCompiled.requested)
      : { types: [], rendererKeys: [], signature: '|' };

  const [modules, setModules] = createSignal<SourceModule[]>(initialList);
  const [activeId, setActiveId] = createSignal<string>(initialFirst.id);
  const [compileState, setCompileState] = createSignal<CompileState>(initialCompiled);
  const [resolveTarget, setResolveTarget] = createSignal<ResolveTarget>(initialTarget);
  const [emitted, setEmitted] = createSignal<TaggedValue | null>(null);

  const [showNewForm, setShowNewForm] = createSignal(false);
  const [newModuleName, setNewModuleName] = createSignal('');
  const [newModuleError, setNewModuleError] = createSignal<string | null>(null);

  // Feedback recording, screenshot capture, and submission dialog state.
  let recorder: Recorder | null = null;
  let shotSeq = 0;
  const [isRecording, setIsRecording] = createSignal(false);
  const [isPaused, setIsPaused] = createSignal(false);
  const [stepCount, setStepCount] = createSignal(0);
  const [shots, setShots] = createSignal<CapturedShot[]>([]);
  const [captureMode, setCaptureMode] = createSignal<CaptureMode>('dom');
  const [capturing, setCapturing] = createSignal(false);
  const [feedbackNotice, setFeedbackNotice] = createSignal('');
  const [dialogOpen, setDialogOpen] = createSignal(false);
  const [editingShotId, setEditingShotId] = createSignal<string | null>(null);
  const [fbKind, setFbKind] = createSignal<FeedbackKind>('bug');
  const [fbTitle, setFbTitle] = createSignal('');
  const [fbDescription, setFbDescription] = createSignal('');
  const [fbSubmitting, setFbSubmitting] = createSignal(false);
  const [fbResult, setFbResult] = createSignal<Saved | null>(null);
  const [fbError, setFbError] = createSignal<string | null>(null);

  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));

  const recordStep = (change: StateChange): void => {
    const rec = recorder;
    if (rec === null) return;
    if (rec.record(change)) {
      setStepCount(rec.stepCount());
    }
  };

  const recordCompile = (moduleId: string, compiled: CompileState): void => {
    if (compiled.kind === 'compiled') {
      recordStep({
        kind: 'compile',
        moduleId,
        outcome: 'compiled',
        decls: renderableDecls(compiled.modules, compiled.requested).map((d) => d.key),
      });
    } else if (compiled.kind === 'failed') {
      recordStep({
        kind: 'compile',
        moduleId,
        outcome: 'failed',
        message: compiled.message,
      });
    }
  };

  const activeModule = createMemo<SourceModule>(() => {
    const list = modules();
    const id = activeId();
    return list.find((m) => m.id === id) ?? list[0];
  });

  const liveIds = createMemo<string[]>(() => modules().map((m) => m.id));

  const compileError = createMemo<string | null>(() => {
    const c = compileState();
    return c.kind === 'failed' ? c.message : null;
  });

  const updateResolveTarget = (compiledModules: ModuleMap, requested: string[]): void => {
    const next = targetOf(compiledModules, requested);
    if (next.signature !== untrack(resolveTarget).signature) {
      setResolveTarget(next);
    }
  };

  // Switch active module atomically and compile immediately with no debounce.
  const activateModule = (
    nextList: SourceModule[],
    targetId: string,
    extra?: () => void,
    beforeCompileRecord?: (chosenDecl: string | null) => void,
  ): void => {
    clearTimeout(timer);
    timer = undefined;
    const target = nextList.find((m) => m.id === targetId);
    if (target === undefined) return;
    const compiled = runCompile(target.source);
    let finalList = nextList;
    let chosenDecl = target.decl;
    if (compiled.kind === 'compiled') {
      const nextChoices = renderableDecls(compiled.modules, compiled.requested);
      chosenDecl = pickDecl(nextChoices, target.decl);
      if (chosenDecl !== target.decl) {
        finalList = updateModuleDecl(nextList, target.id, chosenDecl);
      }
    }
    batch(() => {
      setModules(finalList);
      setActiveId(target.id);
      setCompileState(compiled);
      if (compiled.kind === 'compiled') {
        updateResolveTarget(compiled.modules, compiled.requested);
      }
      extra?.();
    });
    beforeCompileRecord?.(chosenDecl);
    recordCompile(target.id, compiled);
  };

  const onSelectModule = (id: string): void => {
    const list = untrack(modules);
    const prevId = untrack(activeId);
    const target = list.find((m) => m.id === id);
    if (target === undefined) return;
    activateModule(list, id, undefined, () => {
      if (prevId !== target.id) {
        recordStep({
          kind: 'module-select',
          fromId: prevId,
          toId: target.id,
          title: target.title,
        });
      }
    });
  };

  // Source editor: enter `waiting` immediately and debounce the compile.
  const onSourceInput = (nextText: string): void => {
    clearTimeout(timer);
    const editedId = untrack(activeId);
    batch(() => {
      setModules((prev) => updateModuleSource(prev, editedId, nextText));
      setCompileState({ kind: 'waiting' });
    });
    recordStep({
      kind: 'source-edit',
      moduleId: editedId,
      chars: nextText.length,
      lines: nextText.split('\n').length,
    });
    const delay = props.quietMs ?? QUIET_MS;
    timer = setTimeout(() => {
      timer = undefined;
      if (untrack(activeId) !== editedId) return;
      const compiled = runCompile(nextText);
      batch(() => {
        setCompileState(compiled);
        if (compiled.kind === 'compiled') {
          const nextChoices = renderableDecls(compiled.modules, compiled.requested);
          const currentDecl = untrack(activeModule).decl;
          const chosen = pickDecl(nextChoices, currentDecl);
          if (chosen !== currentDecl) {
            setModules((prev) => updateModuleDecl(prev, editedId, chosen));
          }
          updateResolveTarget(compiled.modules, compiled.requested);
        }
      });
      recordCompile(editedId, compiled);
    }, delay);
  };

  const onSelectDecl = (decl: string | null): void => {
    const id = untrack(activeId);
    const prev = untrack(activeModule).decl;
    setModules((prevList) => updateModuleDecl(prevList, id, decl));
    if (decl !== prev) {
      recordStep({
        kind: 'decl-select',
        moduleId: id,
        from: prev,
        to: decl,
      });
    }
  };

  const onToggleNewForm = (): void => {
    batch(() => {
      setShowNewForm((open) => !open);
      setNewModuleName('');
      setNewModuleError(null);
    });
  };

  const onCancelNewModule = (): void => {
    batch(() => {
      setShowNewForm(false);
      setNewModuleName('');
      setNewModuleError(null);
    });
  };

  const onCreateModule = (ev: Event): void => {
    ev.preventDefault();
    const list = untrack(modules);
    const candidate = nextModuleName(list, untrack(newModuleName));
    if (!isValidModuleName(candidate)) {
      setNewModuleError(`"${candidate}" is not a valid ADL module name`);
      return;
    }
    const { modules: nextList, created } = createCustomModule(list, candidate);
    activateModule(
      nextList,
      created.id,
      () => {
        setShowNewForm(false);
        setNewModuleName('');
        setNewModuleError(null);
      },
      (chosenDecl) => {
        recordStep({
          kind: 'module-create',
          id: created.id,
          title: created.title,
          decl: chosenDecl,
        });
      },
    );
  };

  const onResetModule = (): void => {
    const id = untrack(activeId);
    const list = untrack(modules);
    const current = list.find((m) => m.id === id);
    const nextList = resetBuiltInModule(list, id);
    activateModule(nextList, id, undefined, () => {
      if (current !== undefined) {
        recordStep({
          kind: 'module-reset',
          id: current.id,
          title: current.title,
        });
      }
    });
  };

  const onDeleteModule = (): void => {
    const id = untrack(activeId);
    const list = untrack(modules);
    const current = list.find((m) => m.id === id);
    const { modules: nextList, nextActiveId } = deleteCustomModule(list, id);
    if (nextActiveId === null) return;
    activateModule(nextList, nextActiveId, undefined, () => {
      if (current !== undefined) {
        recordStep({
          kind: 'module-delete',
          id: current.id,
          title: current.title,
          nextId: nextActiveId,
        });
      }
    });
  };

  const choices = createMemo<DeclChoice[]>(() => {
    const c = compileState();
    return c.kind === 'compiled' ? renderableDecls(c.modules, c.requested) : [];
  });

  const activeDecl = createMemo<string | null>(() => {
    const c = compileState();
    const current = activeModule().decl;
    if (c.kind !== 'compiled') return current;
    return pickDecl(renderableDecls(c.modules, c.requested), current);
  });

  // The registry base: `?registry=` in the page's URL first, then the
  // service's /config.json, then the fallback. The bar names it, and
  // the loader asks it.
  const [configured] = createResource(configuredRegistry);
  const registry = createMemo(() =>
    registryBase(window.location.search, configured() ?? null),
  );

  // Key the loader on `(registry, sortedTypeNames, sortedRendererKeys)`
  // as a string so field-only edits and transient `waiting` states keep
  // the same key and do not re-fetch `/v1/resolve` or flicker loaded
  // components.
  const loaderKey = createMemo(() => `${registry()}\0${resolveTarget().signature}`);
  const [load] = createResource(loaderKey, () => {
    const target = untrack(resolveTarget);
    return loadComponents<JSX.Element>(
      untrack(registry),
      target.types,
      props.loaderDeps,
      target.rendererKeys,
    );
  });

  const state = createMemo<FormState>(() => {
    const c = compileState();
    if (c.kind === 'waiting') return { kind: 'waiting' };
    if (c.kind === 'failed') return { kind: 'failed', message: c.message };
    const available = renderableDecls(c.modules, c.requested);
    if (available.length === 0) {
      const all = declChoices(c.modules, c.requested);
      return {
        kind: 'failed',
        message:
          all.length === 0
            ? 'the source declares no type to draw a form for'
            : 'no renderable declaration: every declared type takes type parameters',
      };
    }
    const decl = pickDecl(available, activeModule().decl);
    if (decl === null) {
      return { kind: 'failed', message: 'the source declares no type to draw a form for' };
    }
    return formStateOf(c.modules, decl, load()?.loaded ?? []);
  });

  // Derive the active value synchronously from the active editor so a
  // form swap never hands an older form's value to the new serializer.
  const value = createMemo<Validated<unknown> | null>(() => {
    const s = state();
    const entry = emitted();
    if (s.kind !== 'form' || entry === null || entry.veditor !== s.veditor) {
      return null;
    }
    return entry.value;
  });

  // Ignore events from an editor that is no longer active.
  const onFormChange = (
    veditor: OVEditor<unknown, SolidElement>,
    next: Validated<unknown>,
  ): void => {
    const s = untrack(state);
    if (s.kind !== 'form' || s.veditor !== veditor) return;
    setEmitted({ veditor, value: next });
    if (next.isValid) {
      try {
        const raw = JSON.stringify(s.toJson(next.value));
        const summary = raw.length > 160 ? `${raw.slice(0, 157)}...` : raw;
        recordStep({ kind: 'form-value', status: 'valid', summary });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        recordStep({ kind: 'form-value', status: 'invalid', errorCount: 1, errors: [msg] });
      }
    } else {
      recordStep({
        kind: 'form-value',
        status: 'invalid',
        errorCount: next.errors.length,
        errors: [...next.errors],
      });
    }
  };

  // Record registry load results when load() resolves during an active recording.
  createEffect(() => {
    const res = load();
    if (res === undefined) return;
    const target = untrack(resolveTarget);
    recordStep({
      kind: 'registry-load',
      registry: untrack(registry),
      types: [...target.types],
      rendererKeys: [...target.rendererKeys],
      loaded: res.loaded.map((lc) => ({
        typeName: lc.typeName,
        component: lc.component,
        version: lc.version,
        store: lc.store,
      })),
      refusals: [...res.refusals],
    });
  });

  const currentSnapshot = (): PlaygroundSnapshot => {
    const c = untrack(compileState);
    const compileSnap: CompileSnapshot =
      c.kind === 'compiled'
        ? {
            kind: 'compiled',
            decls: renderableDecls(c.modules, c.requested).map((d) => d.key),
          }
        : c.kind === 'failed'
          ? { kind: 'failed', message: c.message }
          : { kind: 'waiting' };

    const s = untrack(state);
    const v = untrack(value);
    let formValue: FormValueSnapshot = { kind: 'none' };
    if (s.kind === 'form' && v !== null) {
      if (!v.isValid) {
        formValue = { kind: 'invalid', errors: [...v.errors] };
      } else {
        try {
          formValue = { kind: 'valid', json: s.toJson(v.value) };
        } catch (err) {
          formValue = {
            kind: 'invalid',
            errors: [err instanceof Error ? err.message : String(err)],
          };
        }
      }
    }

    const loadRes = untrack(load);
    return {
      url: window.location.href,
      registry: untrack(registry),
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      viewport: {
        width: window.innerWidth || 0,
        height: window.innerHeight || 0,
      },
      activeModuleId: untrack(activeId),
      activeDecl: untrack(activeDecl),
      compile: compileSnap,
      formKind: s.kind,
      formValue,
      loaded: (loadRes?.loaded ?? []).map((lc) => ({
        typeName: lc.typeName,
        component: lc.component,
        version: lc.version,
        store: lc.store,
      })),
      refusals: [...(loadRes?.refusals ?? [])],
      modules: untrack(modules).map((m) => ({
        id: m.id,
        title: m.title,
        builtIn: m.builtIn,
        decl: m.decl,
        source: m.source,
      })),
    };
  };

  const resetFeedbackSession = (notice = ''): void => {
    closeStream();
    recorder = null;
    batch(() => {
      setIsRecording(false);
      setIsPaused(false);
      setStepCount(0);
      setShots([]);
      setDialogOpen(false);
      setEditingShotId(null);
      setFbKind('bug');
      setFbTitle('');
      setFbDescription('');
      setFbSubmitting(false);
      setFbResult(null);
      setFbError(null);
      setFeedbackNotice(notice);
    });
  };

  const onStartRecording = (): void => {
    recorder = createRecorder(currentSnapshot(), {
      nowMs: props.feedbackDeps?.nowMs,
      recordedAt: props.feedbackDeps?.recordedAt,
    });
    batch(() => {
      setShots([]);
      setStepCount(0);
      setFbKind('bug');
      setFbTitle('');
      setFbDescription('');
      setFbSubmitting(false);
      setFbResult(null);
      setFbError(null);
      setEditingShotId(null);
      setDialogOpen(false);
      setFeedbackNotice('');
      setIsPaused(false);
      setIsRecording(true);
    });
  };

  const captureShot = async (mode: CaptureMode): Promise<DomShotResult> => {
    if (props.feedbackDeps?.takeShot !== undefined) {
      return await props.feedbackDeps.takeShot(mode);
    }
    if (mode === 'dom') {
      return await takeDomScreenshot();
    }
    if (mode === 'window') {
      const stream = await onceStream(props.feedbackDeps?.captureEnv);
      try {
        return await grabFrame(stream);
      } finally {
        stopStream(stream);
      }
    }
    const stream = await openStream(props.feedbackDeps?.captureEnv, () => {
      setFeedbackNotice('window sharing stopped');
    });
    return await grabFrame(stream);
  };

  const onTakeScreenshot = async (): Promise<void> => {
    if (!untrack(isRecording) || untrack(capturing)) return;
    const mode = untrack(captureMode);
    setCapturing(true);
    try {
      const res = await captureShot(mode);
      if (!untrack(isRecording)) return;
      const id = `shot-${++shotSeq}`;
      const at = recorder?.elapsedMs() ?? 0;
      const nextShot: CapturedShot = {
        id,
        at,
        mode,
        width: res.width,
        height: res.height,
        scale: res.scale,
        png: res.png,
        caption: '',
      };
      let nextIndex = 0;
      setShots((prev) => {
        const next = [...prev, nextShot];
        nextIndex = next.length;
        return next;
      });
      recordStep({
        kind: 'screenshot',
        index: nextIndex,
        mode,
        width: res.width,
        height: res.height,
      });
      setFeedbackNotice(`Screenshot ${nextIndex} captured (${CAPTURE_WORDS[mode]})`);
    } catch (err) {
      if (wasRefused(err)) {
        setFeedbackNotice('the window was not shared');
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        setFeedbackNotice(`Screenshot failed: ${msg}`);
        recorder?.addGap(`screenshot failed (${mode}): ${msg}`);
      }
    } finally {
      setCapturing(false);
    }
  };

  const onFinishRecording = (): void => {
    if (recorder === null) return;
    recorder.pause();
    batch(() => {
      setIsPaused(true);
      setFbError(null);
      setDialogOpen(true);
    });
  };

  const onKeepRecording = (): void => {
    batch(() => {
      setDialogOpen(false);
      setEditingShotId(null);
      setFbError(null);
      if (recorder !== null) {
        recorder.resume();
        setIsPaused(false);
      }
    });
  };

  const onShotCaption = (id: string, caption: string): void => {
    setShots((prev) => prev.map((s) => (s.id === id ? { ...s, caption } : s)));
  };

  const onRemoveShot = (id: string): void => {
    setShots((prev) => prev.filter((s) => s.id !== id));
    if (untrack(editingShotId) === id) {
      setEditingShotId(null);
    }
  };

  const editingShot = createMemo<CapturedShot | null>(() => {
    const id = editingShotId();
    if (id === null) return null;
    return shots().find((s) => s.id === id) ?? null;
  });

  const onKeepShotEdit = (edit: ShotEdit, editedPng: Blob | undefined, caption: string): void => {
    const id = untrack(editingShotId);
    if (id !== null) {
      setShots((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                caption,
                edit: hasEdit(edit) ? edit : undefined,
                editedPng,
              }
            : s,
        ),
      );
    }
    setEditingShotId(null);
  };

  const onSubmitFeedback = async (): Promise<void> => {
    if (recorder === null || untrack(fbSubmitting)) return;
    setFbSubmitting(true);
    setFbError(null);
    try {
      const recording = recorder.finish(currentSnapshot());
      const saved = await saveFeedback(
        {
          title: untrack(fbTitle),
          kind: untrack(fbKind),
          description: untrack(fbDescription),
          recording,
          shots: untrack(shots),
        },
        props.feedbackDeps?.sinkDeps,
      );
      closeStream();
      batch(() => {
        setFbResult(saved);
        setFeedbackNotice(`Saved to ${saved.path}`);
      });
    } catch (err) {
      setFbError(err instanceof Error ? err.message : String(err));
    } finally {
      setFbSubmitting(false);
    }
  };

  const onDownloadFeedback = (): void => {
    if (recorder === null) return;
    const recording = recorder.finish(currentSnapshot());
    const downloaded = downloadFeedback(
      {
        title: untrack(fbTitle),
        kind: untrack(fbKind),
        description: untrack(fbDescription),
        recording,
        shots: untrack(shots),
      },
      props.feedbackDeps?.sinkDeps,
    );
    batch(() => {
      setFbResult(downloaded);
      setFbError(null);
      setFeedbackNotice(`Downloaded ${downloaded.files[0]}`);
    });
  };

  const onDiscardFeedback = (): void => {
    resetFeedbackSession('Recording discarded');
  };

  const onCloseFeedback = (): void => {
    const notice = untrack(feedbackNotice);
    resetFeedbackSession(notice);
  };

  // Capture-phase Alt+Shift+S works anywhere while recording, including inside dialogs.
  const onWindowKeyDown = (ev: KeyboardEvent): void => {
    if (!untrack(isRecording)) return;
    if (!isScreenshotKey(ev)) return;
    ev.preventDefault();
    ev.stopPropagation();
    void onTakeScreenshot();
  };
  window.addEventListener('keydown', onWindowKeyDown, true);
  onCleanup(() => window.removeEventListener('keydown', onWindowKeyDown, true));

  // Release any held window-sticky MediaStream on navigation or unmount.
  const onPageHide = (): void => {
    closeStream();
  };
  window.addEventListener('pagehide', onPageHide);
  onCleanup(() => {
    window.removeEventListener('pagehide', onPageHide);
    closeStream();
  });

  // Record uncaught window errors and rejected promises while recording is active.
  createEffect(() => {
    if (!isRecording() || dialogOpen()) return;
    const onError = (ev: ErrorEvent): void => {
      const msg = ev.message || (ev.error instanceof Error ? ev.error.message : 'Uncaught error');
      const stack = ev.error instanceof Error ? ev.error.stack : undefined;
      recordStep({ kind: 'fault', source: 'error', message: msg, stack });
    };
    const onRejection = (ev: PromiseRejectionEvent): void => {
      const reason = ev.reason;
      const msg =
        reason instanceof Error ? reason.message : String(reason ?? 'Unhandled rejection');
      const stack = reason instanceof Error ? reason.stack : undefined;
      recordStep({ kind: 'fault', source: 'unhandledrejection', message: msg, stack });
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    onCleanup(() => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    });
  });

  return (
    <main class={styles.page}>
      <header class={styles.head}>
        <div class={styles.headTop}>
          <div class={styles.headText}>
            <h1 class={styles.title}>the playground</h1>
            <p class={styles.sub}>
              edit ADL in the tab, see the form drawn live, and read the value it holds
            </p>
          </div>
          <FeedbackBar
            recording={isRecording()}
            paused={isPaused()}
            stepCount={stepCount()}
            capturing={capturing()}
            captureMode={captureMode()}
            captureEnv={props.feedbackDeps?.captureEnv}
            notice={feedbackNotice()}
            getElapsedMs={() => recorder?.elapsedMs() ?? 0}
            onStart={onStartRecording}
            onFinish={onFinishRecording}
            onScreenshot={() => void onTakeScreenshot()}
            onModeChange={setCaptureMode}
          />
        </div>
        <p class={styles.warning} data-part="warning">
          <strong>This is not a sandbox.</strong> A component the registry binds runs on
          this origin with the page's full authority, and it may call the registry this
          page points at.
        </p>
      </header>
      <div class={styles.panes}>
        <section class={styles.pane} data-pane="source">
          <h2 class={styles.paneHead}>the source</h2>
          <label class={styles.pickerRow}>
            <span>the module</span>
            <select
              class={styles.picker}
              data-part="picker"
              ref={(el) => {
                // Keep the selected option synced after module list changes.
                createEffect(() => {
                  modules();
                  el.value = activeId();
                });
              }}
              onChange={(e) => onSelectModule(e.currentTarget.value)}
            >
              <For each={modules()}>
                {(m) => <option value={m.id}>{m.title}</option>}
              </For>
            </select>
          </label>
          <div class={styles.sourceActions}>
            <button
              type="button"
              class={styles.actionBtn}
              data-part="new-module"
              onClick={onToggleNewForm}
            >
              New module
            </button>
            <Show when={isModifiedSample(activeModule())}>
              <button
                type="button"
                class={styles.actionBtn}
                data-part="reset-module"
                onClick={onResetModule}
              >
                Reset
              </button>
            </Show>
            <Show when={!activeModule().builtIn}>
              <button
                type="button"
                class={styles.actionBtn}
                data-part="delete-module"
                onClick={onDeleteModule}
              >
                Delete
              </button>
            </Show>
          </div>
          <Show when={showNewForm()}>
            <form
              class={styles.newModuleForm}
              data-part="new-module-form"
              onSubmit={onCreateModule}
            >
              <div class={styles.newModuleRow}>
                <input
                  class={styles.newModuleInput}
                  data-part="new-module-name"
                  type="text"
                  aria-label="new module name"
                  placeholder="custom"
                  value={newModuleName()}
                  onInput={(e) => {
                    setNewModuleName(e.currentTarget.value);
                    setNewModuleError(null);
                  }}
                />
                <button
                  type="submit"
                  class={styles.actionBtn}
                  data-part="new-module-create"
                >
                  Create
                </button>
                <button
                  type="button"
                  class={styles.actionBtn}
                  data-part="new-module-cancel"
                  onClick={onCancelNewModule}
                >
                  Cancel
                </button>
              </div>
              <Show when={newModuleError() !== null}>
                <p class={styles.newModuleError} data-part="new-module-error">
                  {newModuleError()}
                </p>
              </Show>
            </form>
          </Show>
          <Show when={choices().length >= 1}>
            <label class={styles.pickerRow}>
              <span>the declaration</span>
              <select
                class={styles.picker}
                data-part="decl-picker"
                ref={(el) => {
                  // Options are replaced on every compile, and a browser
                  // clears a select whose options went, so write the
                  // value back after each change.
                  createEffect(() => {
                    choices();
                    el.value = activeDecl() ?? '';
                  });
                }}
                onChange={(e) => onSelectDecl(e.currentTarget.value || null)}
              >
                <For each={choices()}>
                  {(c) => (
                    <option value={c.key}>
                      {c.form} {c.key}
                    </option>
                  )}
                </For>
              </select>
            </label>
          </Show>
          <SourceEditor
            moduleId={activeModule().id}
            value={activeModule().source}
            error={compileError()}
            onChange={onSourceInput}
            liveIds={liveIds()}
            class={styles.sourceEditor}
            ariaLabel="the ADL source"
          />
        </section>
        <section class={styles.pane} data-pane="form">
          <h2 class={styles.paneHead}>the form</h2>
          <FormPane state={state()} onChange={onFormChange} />
        </section>
        <section class={styles.pane} data-pane="value">
          <h2 class={styles.paneHead}>the value</h2>
          <ValuePane state={state()} value={value()} />
        </section>
      </div>
      <RegistryBar base={registry()} result={load()} />
      <FeedbackDialog
        open={dialogOpen()}
        stepCount={stepCount()}
        kind={fbKind()}
        title={fbTitle()}
        description={fbDescription()}
        shots={shots()}
        submitting={fbSubmitting()}
        result={fbResult()}
        error={fbError()}
        onKindChange={setFbKind}
        onTitleChange={setFbTitle}
        onDescriptionChange={setFbDescription}
        onShotCaption={onShotCaption}
        onEditShot={(id) => setEditingShotId(id)}
        onRemoveShot={onRemoveShot}
        onKeepRecording={onKeepRecording}
        onDiscard={onDiscardFeedback}
        onDownload={onDownloadFeedback}
        onSubmit={() => void onSubmitFeedback()}
        onClose={onCloseFeedback}
      />
      <ShotEditor
        shot={editingShot()}
        renderEdit={props.feedbackDeps?.renderEdit}
        onKeep={onKeepShotEdit}
        onCancel={() => setEditingShotId(null)}
      />
    </main>
  );
}
