/**
 * Onde os composables de visao buscam o wasm e os modelos do MediaPipe quando
 * quem os usa nao diz outro lugar.
 *
 * O wasm precisa ser da mesma versao do `@mediapipe/tasks-vision` que vai no
 * pacote: o JS e o wasm conversam por uma interface interna, e uma versao
 * diferente quebra sem aviso claro. Por isso a versao esta fixada aqui, igual a
 * da dependencia, e um teste confere as duas.
 *
 * Quem precisa funcionar sem internet, ou sem liberar CDN na politica de
 * seguranca de conteudo, serve esses arquivos do proprio servidor e passa
 * `wasmPath` e `modelAssetPath` aos composables.
 */
export const MEDIAPIPE_VERSION = '0.10.22-rc.20250304';

export const MEDIAPIPE_WASM_PATH = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;

const MODELS = 'https://storage.googleapis.com/mediapipe-models';

export const FACE_LANDMARKER_MODEL = `${MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`;

export const GESTURE_RECOGNIZER_MODEL = `${MODELS}/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task`;

export const POSE_LANDMARKER_MODEL = `${MODELS}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`;

/**
 * Opcoes comuns aos composables que carregam um modelo de visao.
 */
export interface VisionAssetOptions {
  /** Pasta com os arquivos `vision_wasm_*` do MediaPipe. Padrao: {@link MEDIAPIPE_WASM_PATH}. */
  wasmPath?: string;
  /** Endereco do arquivo `.task` do modelo. Padrao: o do Google para cada composable. */
  modelAssetPath?: string;
}
