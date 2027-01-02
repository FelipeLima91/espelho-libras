import type { ResultadoHolistic } from './core';

/** Só o que usamos da API global do pacote @mediapipe/holistic, que não é um módulo ES. */
interface Holistic {
  setOptions(o: Record<string, unknown>): void;
  onResults(f: (r: Resultado) => void): void;
  initialize(): Promise<void>;
  send(e: { image: HTMLVideoElement | HTMLCanvasElement }): Promise<void>;
  reset(): void;
  close(): Promise<void>;
}
/** `image` é o quadro exato em que os pontos foram vistos. */
export type Resultado = ResultadoHolistic & { image?: HTMLCanvasElement | ImageBitmap };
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

async function criar(aoResultado: (r: Resultado) => void): Promise<Holistic> {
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
export function carregar(aoResultado: (r: Resultado) => void): Promise<Holistic> {
  pronto ??= criar(aoResultado).catch(e => { pronto = null; throw e; });
  return pronto;
}

/** Joga fora o rastreador e faz outro. Conserta também quando o celular tirou a placa de vídeo do app em segundo plano. */
export async function refazer(aoResultado: (r: Resultado) => void): Promise<Holistic> {
  const velho = await pronto?.catch(() => null);
  pronto = null;
  try { await velho?.close(); } catch { /* já estava quebrado */ }
  return carregar(aoResultado);
}

/** O rastreador usa a placa de vídeo no próprio canvas da imagem. Celular com pouca memória pode tirar a placa do app. */
export function semPlaca({ image }: Resultado): boolean {
  if (!(image instanceof HTMLCanvasElement)) return false;
  return (image.getContext('webgl2') ?? image.getContext('webgl'))?.isContextLost() ?? false;
}
