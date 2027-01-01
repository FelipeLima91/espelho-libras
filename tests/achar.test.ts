import { describe, expect, it } from 'vitest';
import { achar } from '../src/achar';
import { escalar, espelhar, type Ponto, type Quadro } from '../src/core';

/** Movimentos inventados, sem gravação de ninguém. `f` diz onde a mão está; `dedos` muda a forma. */
function gesto(f: (u: number) => [number, number], dedos: number, n = 20, passo = 80): Quadro[] {
  return Array.from({ length: n }, (_, k) => {
    const [x, y] = f(k / (n - 1));
    const d = Array.from({ length: 21 }, (_, i): Ponto => i ? [x + ((i - 1) >> 2) * 45 - 90, y - 100 - ((i - 1) % 4) * 40 * dedos, 0] : [x, y, 0]);
    return { t: k * passo, p: [[0, -700, 0], [500, 0, 0], [-500, 0, 0], [600, 700, 0], [-600, 700, 0], [400, 900, 0], [-400, 200, 0]], d, e: null, f: null };
  });
}
const A = gesto(u => [-400 + 500 * u, -300], 1), B = gesto(u => [-300, 300 - 600 * u], -0.6), C = gesto(u => [300 * Math.sin(9 * u), 100], 0.1);
const junta = (...l: Quadro[][]) => l.flatMap((qs, i) => qs.map(q => ({ ...q, t: q.t + i * 2000 })));
const banco = [{ sinal: 'a', quadros: A }, { sinal: 'b', quadros: B }];

describe('achar em vídeo longo', () => {
  it('acha cada sinal no lugar certo', () => {
    const r = achar(banco, junta(B, C, A));
    expect(r.map(x => x.sinal)).toEqual(['b', 'a']);
    expect(r[0].ini).toBeLessThan(600);
    expect(r[1].ini).toBeGreaterThan(3500);
  });
  it('acha em outro ritmo e com a outra mão', () => {
    expect(achar(banco, junta(C, gesto(u => [-400 + 500 * u, -300], 1, 13))).map(x => x.sinal)).toEqual(['a']);
    expect(achar(banco, junta(C, espelhar(B))).map(x => x.sinal)).toEqual(['b']);
  });
  it('não inventa quando não há nada conhecido', () => {
    expect(achar(banco, C)).toEqual([]);
    expect(achar([], A)).toEqual([]);
    expect(escalar([])).toBeNull();
  });
});
