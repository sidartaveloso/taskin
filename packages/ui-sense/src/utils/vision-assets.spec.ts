import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';
import { useFaceLandmarker } from '../composables/use-face-landmarker';
import { useGestureRecognizer } from '../composables/use-gesture-recognizer';
import { usePoseLandmarker } from '../composables/use-pose-landmarker';
import {
  FACE_LANDMARKER_MODEL,
  GESTURE_RECOGNIZER_MODEL,
  MEDIAPIPE_VERSION,
  MEDIAPIPE_WASM_PATH,
  POSE_LANDMARKER_MODEL,
  type VisionAssetOptions,
} from './vision-assets';

const mediapipe = vi.hoisted(() => {
  const task = { close: vi.fn(), detectForVideo: vi.fn(), recognize: vi.fn(), detect: vi.fn() };
  return {
    forVisionTasks: vi.fn(async (path: string) => ({ path })),
    face: vi.fn(async () => task),
    gesture: vi.fn(async () => task),
    pose: vi.fn(async () => task),
  };
});

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: mediapipe.forVisionTasks },
  FaceLandmarker: { createFromOptions: mediapipe.face },
  GestureRecognizer: { createFromOptions: mediapipe.gesture },
  PoseLandmarker: { createFromOptions: mediapipe.pose },
}));

vi.mock('./camera', () => ({ attachCamera: vi.fn(async () => () => {}) }));

type Start = (options: VisionAssetOptions) => { startDetection: () => Promise<void> };

const composables: Array<[string, Start, ReturnType<typeof vi.fn>, string]> = [
  ['useFaceLandmarker', (options) => useFaceLandmarker(ref(null), options), mediapipe.face, FACE_LANDMARKER_MODEL],
  [
    'useGestureRecognizer',
    (options) => useGestureRecognizer(ref(null), options),
    mediapipe.gesture,
    GESTURE_RECOGNIZER_MODEL,
  ],
  ['usePoseLandmarker', (options) => usePoseLandmarker(ref(null), options), mediapipe.pose, POSE_LANDMARKER_MODEL],
];

async function startWith(start: Start, options: VisionAssetOptions) {
  let startDetection: () => Promise<void> = async () => {};
  mount(
    defineComponent({
      setup() {
        startDetection = start(options).startDetection;
        return () => null;
      },
    }),
  );
  await startDetection();
}

describe('vision assets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it.each(composables)('%s loads the wasm and the model from the paths it is given', async (_, start, create) => {
    await startWith(start, { wasmPath: '/admin/vision/wasm', modelAssetPath: '/admin/vision/models/model.task' });

    expect(mediapipe.forVisionTasks).toHaveBeenCalledWith('/admin/vision/wasm');
    expect(create).toHaveBeenCalledWith(
      { path: '/admin/vision/wasm' },
      expect.objectContaining({
        baseOptions: expect.objectContaining({ modelAssetPath: '/admin/vision/models/model.task' }),
      }),
    );
  });

  it.each(composables)('%s keeps the public addresses when no path is given', async (_, start, create, model) => {
    await startWith(start, {});

    expect(mediapipe.forVisionTasks).toHaveBeenCalledWith(MEDIAPIPE_WASM_PATH);
    expect(create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ baseOptions: expect.objectContaining({ modelAssetPath: model }) }),
    );
  });

  it('pins the default wasm to the MediaPipe version bundled with the package', () => {
    const packageJson = JSON.parse(readFileSync(resolve(__dirname, '../../package.json'), 'utf8'));

    expect(packageJson.dependencies['@mediapipe/tasks-vision']).toBe(MEDIAPIPE_VERSION);
    expect(MEDIAPIPE_WASM_PATH).toContain(`@${MEDIAPIPE_VERSION}/`);
  });
});
