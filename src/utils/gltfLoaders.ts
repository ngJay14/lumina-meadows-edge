import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { useGLTF } from '@react-three/drei';

export const LOCAL_DRACO_DECODER_PATH = '/decoders/draco/';
export const LOCAL_MESHOPT_DECODER_PATH = '/decoders/meshopt/meshopt_decoder.module.js';

let sharedDracoLoader: DRACOLoader | null = null;
let dreiConfigured = false;

/**
 * Configures `@react-three/drei`'s `useGLTF` to use our locally bundled Draco decoder
 * in `public/decoders/draco/` so ZERO external CDN requests are ever made.
 */
export function ensureLocalDreiDecoders(): void {
  if (dreiConfigured) return;
  dreiConfigured = true;
  try {
    useGLTF.setDecoderPath(LOCAL_DRACO_DECODER_PATH);
  } catch {
    // Safe no-op in non-browser/test environments
  }
}

/**
 * Returns a singleton `DRACOLoader` pointed strictly at `/decoders/draco/`.
 */
export function getLocalDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(LOCAL_DRACO_DECODER_PATH);
    sharedDracoLoader.setDecoderConfig({ type: 'wasm' });
  }
  return sharedDracoLoader;
}

/**
 * Creates a `GLTFLoader` pre-wired with local Draco WASM + Meshopt decoders (zero CDN).
 */
export function createConfiguredGltfLoader(): GLTFLoader {
  ensureLocalDreiDecoders();
  const loader = new GLTFLoader();
  loader.setDRACOLoader(getLocalDracoLoader());
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

// Configure drei immediately on module load
ensureLocalDreiDecoders();
