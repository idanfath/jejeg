// MediaPipe task factories (main thread or module worker). WASM + models are self-hosted under /public.
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

type WasmFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

let factory: unknown = null;

/**
 * Fileset for a new task. In a module worker the WASM loader is an ES import, which only runs once: after the
 * first task is created MediaPipe clears self.ModuleFactory, and the second task (pose) fails with
 * "ModuleFactory not set". So import the loader ourselves once, keep the factory, and put it back each time.
 */
export async function fileset(inModuleWorker: boolean): Promise<WasmFileset> {
  // Absolute URL: in Vite dev, root-relative dynamic imports of /public files get '?import' and fail.
  const fs = await FilesetResolver.forVisionTasks(new URL('/wasm', self.location.origin).href, inModuleWorker);
  if (inModuleWorker) {
    const g = self as unknown as { ModuleFactory?: unknown };
    if (!factory) { await import(/* @vite-ignore */ fs.wasmLoaderPath); factory = g.ModuleFactory; }
    g.ModuleFactory = factory;
  }
  return fs;
}

export async function createLandmarker(inModuleWorker: boolean) {
  return FaceLandmarker.createFromOptions(await fileset(inModuleWorker), {
    baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
}
