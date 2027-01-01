import type { ResultadoHolistic } from './core';

/** Só o que usamos da API global do pacote @mediapipe/holistic, que não é um módulo ES. */
interface Holistic {
  setOptions(o: Record<string, unknown>): void;
  onResults(f: (r: ResultadoHolistic) => void): void;
  initialize(): Promise<void>;
  send(e: { image: HTMLVideoElement | HTMLCanvasElement }): Promise<void>;
  reset(): void;
}
declare global {
  interface Window { Holistic?: new (c: { locateFile: (f: string) => string }) => Holistic }
}

/** Arquivos copiados por scripts/copiar-mediapipe.mjs. Nada vem de servidor externo. */
const BASE = `${import.meta.env.BASE_URL}mediapipe/`;
/** Mais nitidez nos dedos, no mesmo formato 4:3 de antes: 16:9 pode cortar as laterais com o celular em pé. Aparelhos simples caem para o que suportam. */
export const VIDEO_IDEAL: MediaTrackConstraints = {
  facingMode: 'user',
  width: { ideal: 1280 },
  height: { ideal: 960 },
  frameRate: { ideal: 30 },
};
let pronto: Promise<Holistic> | null = null;

async function criar(aoResultado: (r: ResultadoHolistic) => void): Promise<Holistic> {
  if (!window.Holistic) {
    await new Promise<void>((ok, falha) => {
      const s = document.createElement('script');
      s.src = `${BASE}holistic.js`;
      s.onload = () => ok();
      s.onerror = () => falha(new Error('Não consegui carregar o rastreador.'));
      document.head.append(s);
    });
  }
  const h = new window.Holistic!({ locateFile: f => BASE + f });
  h.setOptions({ modelComplexity: 1, smoothLandmarks: true, refineFaceLandmarks: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
  h.onResults(aoResultado);
  await h.initialize();
  return h;
}

/** Carrega uma vez só; em caso de falha, a próxima chamada tenta de novo. */
export function carregar(aoResultado: (r: ResultadoHolistic) => void): Promise<Holistic> {
  pronto ??= criar(aoResultado).catch(e => { pronto = null; throw e; });
  return pronto;
}
