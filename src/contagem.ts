/** Contagem de mãos para comparar rastreadores. Puro: sem DOM e sem MediaPipe. */

export interface Marco2D { x: number; y: number }

/** Duas detecções quase no mesmo lugar são a mesma mão contada duas vezes. */
function mesmaMao(a: Marco2D[], b: Marco2D[]): boolean {
  const d = (p: Marco2D, q: Marco2D) => Math.hypot(p.x - q.x, p.y - q.y);
  const tamanho = Math.max(d(a[0], a[9]), d(b[0], b[9]));
  return a.reduce((s, p, i) => s + d(p, b[i]), 0) / a.length < 0.3 * tamanho;
}

/** Quantas mãos diferentes há no quadro, de 0 a 2. */
export function contarMaos(maos: Marco2D[][]): number {
  const [a, b] = maos;
  return !a ? 0 : !b || mesmaMao(a, b) ? 1 : 2;
}

export interface Placar { quadros: number; todas: number; algumas: number; ms: number }

/** Resume um teste: em que parte dos quadros apareceram todas as mãos do sinal, ou só parte delas. */
export function resumir(quadros: { maos: number; ms: number }[], esperadas: number): Placar {
  const n = quadros.length, pct = (k: number) => n ? Math.round(100 * k / n) : 0;
  return {
    quadros: n,
    todas: pct(quadros.filter(q => q.maos >= esperadas).length),
    algumas: pct(quadros.filter(q => q.maos > 0 && q.maos < esperadas).length),
    ms: n ? Math.round(quadros.reduce((s, q) => s + q.ms, 0) / n) : 0,
  };
}
