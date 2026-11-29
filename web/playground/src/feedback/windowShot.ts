// Window screenshot capture through the browser's getDisplayMedia API.
//
// Supports three capture modes: DOM snapshot (default, works over plain HTTP),
// single-shot window capture, and sticky window capture that holds one stream
// across multiple shots until the recording ends.

/** Available screenshot capture modes. */
export type CaptureMode = 'dom' | 'window' | 'window-sticky';

/** Capture modes in display order. */
export const CAPTURE_MODES: readonly CaptureMode[] = ['dom', 'window', 'window-sticky'];

/** Short labels for the capture-mode selector. */
export const CAPTURE_WORDS: Readonly<Record<CaptureMode, string>> = {
  dom: 'Page (DOM)',
  window: 'Window (once)',
  'window-sticky': 'Window (keep)',
};

/** Descriptive labels written into feedback Markdown reports. */
export const MODE_WORDS: Readonly<Record<CaptureMode, string>> = {
  dom: 'DOM snapshot',
  window: 'Window capture',
  'window-sticky': 'Window capture (shared stream)',
};

/** Minimal browser surface needed by window capture helpers. */
export interface CaptureEnv {
  readonly isSecureContext?: boolean;
  readonly mediaDevices?: {
    readonly getDisplayMedia?: (constraints?: DisplayMediaStreamOptions) => Promise<MediaStream>;
  };
}

/** Availability check result for browser window capture. */
export interface CanCaptureResult {
  readonly ok: boolean;
  readonly reason?: string;
}

/** Rasterized PNG frame captured from a MediaStream. */
export interface FrameResult {
  readonly png: Blob;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

/** Optional document and window overrides for frame rasterization. */
export interface GrabFrameOptions {
  readonly doc?: Document;
  readonly win?: Window;
}

let activeStream: MediaStream | null = null;

/** Report whether a capture mode uses getDisplayMedia window capture. */
export function isWindowMode(mode: CaptureMode): boolean {
  return mode === 'window' || mode === 'window-sticky';
}

function defaultEnv(): CaptureEnv {
  const g = globalThis as {
    isSecureContext?: boolean;
    navigator?: { mediaDevices?: CaptureEnv['mediaDevices'] };
  };
  return {
    isSecureContext: g.isSecureContext,
    mediaDevices: g.navigator?.mediaDevices,
  };
}

/** Check whether the current environment supports getDisplayMedia window capture. */
export function canCapture(env: CaptureEnv = defaultEnv()): CanCaptureResult {
  if (!env.isSecureContext) {
    return { ok: false, reason: 'window capture requires HTTPS or localhost' };
  }
  if (typeof env.mediaDevices?.getDisplayMedia !== 'function') {
    return { ok: false, reason: 'this browser does not support getDisplayMedia' };
  }
  return { ok: true };
}

function isStreamLive(stream: MediaStream | null): stream is MediaStream {
  if (stream === null) return false;
  const tracks = typeof stream.getVideoTracks === 'function' ? stream.getVideoTracks() : [];
  if (tracks.length === 0) {
    const all = typeof stream.getTracks === 'function' ? stream.getTracks() : [];
    return all.some((t) => t.readyState === 'live');
  }
  return tracks.some((t) => t.readyState === 'live');
}

/** Return the held sticky MediaStream if it is still live, or null. */
export function heldStream(): MediaStream | null {
  if (!isStreamLive(activeStream)) {
    activeStream = null;
    return null;
  }
  return activeStream;
}

/** Stop every track on a MediaStream. */
export function stopStream(stream: MediaStream | null | undefined): void {
  if (!stream || typeof stream.getTracks !== 'function') return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore tracks that are already stopped.
    }
  }
}

/** Stop and clear the held sticky MediaStream. */
export function closeStream(): void {
  const current = activeStream;
  activeStream = null;
  stopStream(current);
}

/** Request one video-only display stream from getDisplayMedia. */
export async function onceStream(env: CaptureEnv = defaultEnv()): Promise<MediaStream> {
  const check = canCapture(env);
  if (!check.ok) {
    throw new Error(check.reason ?? 'window capture is unavailable');
  }
  const getDisplayMedia = env.mediaDevices!.getDisplayMedia!;
  const constraints: DisplayMediaStreamOptions = {
    video: { displaySurface: 'window' } as MediaTrackConstraints,
    audio: false,
  };
  return await getDisplayMedia.call(env.mediaDevices, constraints);
}

/**
 * Return the held sticky MediaStream, or prompt for a new one and hold it
 * until closed or ended by the browser.
 */
export async function openStream(
  env: CaptureEnv = defaultEnv(),
  onEnded?: () => void,
): Promise<MediaStream> {
  const existing = heldStream();
  if (existing !== null) {
    return existing;
  }
  const stream = await onceStream(env);
  activeStream = stream;
  const tracks = typeof stream.getVideoTracks === 'function' ? stream.getVideoTracks() : [];
  for (const track of tracks) {
    if (typeof track.addEventListener === 'function') {
      track.addEventListener(
        'ended',
        () => {
          if (activeStream === stream) {
            activeStream = null;
          }
          onEnded?.();
        },
        { once: true },
      );
    }
  }
  return stream;
}

/** Report whether an error represents user refusal or cancellation of screen capture. */
export function wasRefused(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const name = (err as { name?: unknown }).name;
  return name === 'NotAllowedError' || name === 'AbortError';
}

/** Compute the effective pixel scale of a captured frame against the viewport width. */
export function frameScale(videoWidth: number, viewportWidth: number): number {
  if (
    !Number.isFinite(videoWidth) ||
    !Number.isFinite(viewportWidth) ||
    videoWidth <= 0 ||
    viewportWidth <= 0
  ) {
    return 1;
  }
  return Math.round((videoWidth / viewportWidth) * 100) / 100;
}

/** Capture one video frame from a live MediaStream as a PNG Blob. */
export async function grabFrame(
  stream: MediaStream,
  opts: GrabFrameOptions = {},
): Promise<FrameResult> {
  const doc = opts.doc ?? document;
  const win = opts.win ?? window;
  const video = doc.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;

  try {
    if (video.readyState < 2 || video.videoWidth === 0) {
      await new Promise<void>((resolve, reject) => {
        const onReady = (): void => {
          cleanup();
          resolve();
        };
        const onErr = (): void => {
          cleanup();
          reject(new Error('video stream failed to load a frame'));
        };
        const cleanup = (): void => {
          video.removeEventListener('loadeddata', onReady);
          video.removeEventListener('loadedmetadata', onReady);
          video.removeEventListener('error', onErr);
        };
        video.addEventListener('loadeddata', onReady, { once: true });
        video.addEventListener('loadedmetadata', onReady, { once: true });
        video.addEventListener('error', onErr, { once: true });
        if (typeof video.play === 'function') {
          void Promise.resolve(video.play()).catch(() => {
            // Autoplay rejection is non-fatal when metadata already loads.
          });
        }
      });
    }

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (width <= 0 || height <= 0) {
      throw new Error('captured video frame has zero dimensions');
    }

    const canvas = doc.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      throw new Error('canvas 2d context is unavailable');
    }
    ctx.drawImage(video, 0, 0, width, height);

    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob === null) {
          reject(new Error('canvas failed to encode PNG frame'));
          return;
        }
        resolve(blob);
      }, 'image/png');
    });

    const viewportW = win.innerWidth || width;
    return {
      png,
      width,
      height,
      scale: frameScale(width, viewportW),
    };
  } finally {
    try {
      if (typeof video.pause === 'function') {
        video.pause();
      }
    } catch {
      // Ignore cleanup errors.
    }
    video.srcObject = null;
  }
}
