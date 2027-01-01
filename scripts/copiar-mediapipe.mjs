// Copia os rastreadores do npm para public/, para o site não depender de CDN.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const caminho = p => fileURLToPath(new URL(`../${p}`, import.meta.url));
const de = caminho('node_modules/@mediapipe/holistic/');
const para = caminho('public/mediapipe/');
// heavy e lite não são usados com modelComplexity 1.
const ignorar = /^(package\.json|README\.md|index\.d\.ts|pose_landmark_(heavy|lite)\.tflite)$/;

mkdirSync(`${para}novo`, { recursive: true });
for (const f of readdirSync(de)) if (!ignorar.test(f)) cpSync(de + f, para + f);

// Rastreador novo, usado só na página de teste. O modelo não vem no npm: baixa uma vez e confere.
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) cpSync(caminho(`node_modules/@mediapipe/tasks-vision/wasm/${f}`), `${para}novo/${f}`);
const MODELO = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const SHA256 = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';
const destino = `${para}novo/hand_landmarker.task`;
const confere = b => createHash('sha256').update(b).digest('hex') === SHA256;
if (!existsSync(destino) || !confere(readFileSync(destino))) {
  const r = await fetch(MODELO);
  if (!r.ok) throw new Error(`Não consegui baixar o modelo das mãos: ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (!confere(b)) throw new Error('O modelo das mãos baixado não é o esperado.');
  writeFileSync(destino, b);
}
