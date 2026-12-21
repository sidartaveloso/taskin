---
'@opentask/ui-sense': minor
---

Os composables de visão (`useFaceLandmarker`, `useGestureRecognizer` e `usePoseLandmarker`) aceitam `wasmPath` e
`modelAssetPath`, para quem serve o wasm e os modelos do MediaPipe do próprio servidor: funciona sem internet e sem
liberar CDN na política de segurança de conteúdo. Sem as opções, os endereços públicos continuam os mesmos, agora
exportados (`MEDIAPIPE_WASM_PATH`, `FACE_LANDMARKER_MODEL`, `GESTURE_RECOGNIZER_MODEL`, `POSE_LANDMARKER_MODEL`).

O rosto buscava o wasm em `@latest`, diferente da versão do JS que vai no pacote; agora os três usam a mesma versão,
`MEDIAPIPE_VERSION`, e um teste confere que ela é a da dependência.
