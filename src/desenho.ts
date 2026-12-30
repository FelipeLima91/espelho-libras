import { INDICE_ROSTO, LINHAS_ROSTO, type Ponto, type QuadroBruto } from './core';

const LINHAS_MAO = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 13, 17, 0], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const LINHAS_ROSTO_SALVAS = LINHAS_ROSTO.map(l => l.map(i => INDICE_ROSTO[i]));
const BRACOS = [5, 3, 1, 2, 4, 6];

/** Desenha um quadro. `proj` leva um ponto para pixels do canvas. */
export function desenhar(c: CanvasRenderingContext2D, q: QuadroBruto, proj: (p: Ponto) => [number, number], escala = 1): void {
  const linha = (pts: Ponto[], idx: number[]) => {
    c.beginPath();
    idx.forEach((i, k) => { const [x, y] = proj(pts[i]); if (k) c.lineTo(x, y); else c.moveTo(x, y); });
    c.stroke();
  };
  c.lineCap = c.lineJoin = 'round';
  if (q.f) { c.strokeStyle = '#dfe8e6'; c.lineWidth = 1.5 * escala; for (const l of LINHAS_ROSTO_SALVAS) linha(q.f, l); }
  if (q.p) { c.strokeStyle = '#7fa8a2'; c.lineWidth = 5 * escala; linha(q.p, BRACOS); }
  for (const [mao, cor] of [[q.d, '#ffc53d'], [q.e, '#5ad1ff']] as const) {
    if (!mao) continue;
    c.strokeStyle = c.fillStyle = cor;
    c.lineWidth = 3.5 * escala;
    for (const l of LINHAS_MAO) linha(mao, l);
    for (const p of mao) { const [x, y] = proj(p); c.beginPath(); c.arc(x, y, 3.5 * escala, 0, 7); c.fill(); }
  }
}
