// Copia o rastreador do npm para public/, para o app não depender de CDN.
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const de = fileURLToPath(new URL('../node_modules/@mediapipe/holistic/', import.meta.url));
const para = fileURLToPath(new URL('../public/mediapipe/', import.meta.url));
// heavy e lite não são usados com modelComplexity 1.
const ignorar = /^(package\.json|README\.md|index\.d\.ts|pose_landmark_(heavy|lite)\.tflite)$/;

mkdirSync(para, { recursive: true });
for (const f of readdirSync(de)) if (!ignorar.test(f)) cpSync(de + f, para + f);
