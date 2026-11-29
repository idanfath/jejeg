// FaceLandmarker factory (main thread or module worker). WASM + model are self-hosted under /public.
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

export async function createLandmarker(inModuleWorker: boolean) {
  // Absolute URL: in Vite dev, root-relative dynamic imports of /public files get '?import' and fail.
  const fileset = await FilesetResolver.forVisionTasks(new URL('/wasm', self.location.origin).href, inModuleWorker);
  return FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
}
