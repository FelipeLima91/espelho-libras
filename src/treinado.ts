/**
 * Modelo treinado com a MINDS-Libras: reconhece 20 sinais, sem precisar de gravação no aparelho.
 * Roda no navegador e recebe só pontos. Puro, menos `carregar`, que baixa os pesos.
 * A preparação dos pontos tem de ser igual à do treino: mudou aqui, treine de novo.
 */
import type { Ponto, Pontos, Quadro } from './core';

interface Tensor { nome: string; n: number; escala: number }
export interface Receita { sinais: string[]; tensores: Tensor[] }
type Pesos = Record<string, Float32Array>;
export interface Treinado { sinais: string[]; pesos: Pesos }

const T = 48; // quadros após reamostragem
const MAO = 43; // 20 pontos, punho e presença
const CORPO = [0, 3, 4, 5, 6]; // nariz, cotovelos e punhos
const F = 2 * (2 * MAO + 2 * CORPO.length); // posição e velocidade
const C = 128; // canais
const DILATACAO = [1, 1, 2, 2];
const ESPERA_Y = 0.7; // punho abaixo daqui: a mão ainda está subindo ou já desceu

/** Quadros normalizados -> T linhas de F números. */
export function preparar(qs: Quadro[]): Float32Array {
  const y = (l: Pontos) => l ? l[0][1] / 1000 : 9;
  const altos = qs.filter(q => Math.min(y(q.d), y(q.e)) < ESPERA_Y);
  const [ini, fim] = altos.length >= 6 ? [altos[0].t, altos[altos.length - 1].t] : [qs[0].t, qs[qs.length - 1].t];
  const x = new Float32Array(T * F);
  const mao = (l: Ponto[] | null, em: number) => {
    if (!l) return;
    const [px, py] = l[0], tam = Math.hypot(l[9][0] - px, l[9][1] - py) + 50;
    for (let i = 1; i < 21; i++) { x[em + 2 * i - 2] = (l[i][0] - px) / tam; x[em + 2 * i - 1] = (l[i][1] - py) / tam; }
    x[em + 40] = px / 1000; x[em + 41] = py / 1000; x[em + 42] = 1;
  };
  for (let k = 0, j = 0; k < T; k++) {
    const t = ini + (fim - ini) * k / (T - 1);
    while (j < qs.length - 1 && Math.abs(qs[j + 1].t - t) < Math.abs(qs[j].t - t)) j++;
    mao(qs[j].d, k * F);
    mao(qs[j].e, k * F + MAO);
    CORPO.forEach((p, i) => { for (const c of [0, 1]) x[k * F + 2 * MAO + 2 * i + c] = qs[j].p[p][c] / 1000; });
    if (k) for (let i = 0; i < F / 2; i++) x[k * F + F / 2 + i] = x[k * F + i] - x[(k - 1) * F + i];
  }
  return x;
}

/** GELU exata, com a aproximação de erf de Abramowitz e Stegun (erro até 1,5e-7). */
function gelu(v: number): number {
  const z = Math.abs(v) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
  const erf = 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-z * z);
  return v * 0.5 * (1 + (v < 0 ? -erf : erf));
}

/** Camada linear aplicada a cada linha. */
function linear(x: Float32Array, de: number, para: number, w: Float32Array, b?: Float32Array): Float32Array {
  const linhas = x.length / de, r = new Float32Array(linhas * para);
  for (let k = 0; k < linhas; k++) for (let o = 0; o < para; o++) {
    let s = b ? b[o] : 0;
    for (let i = 0; i < de; i++) s += w[o * de + i] * x[k * de + i];
    r[k * para + o] = s;
  }
  return r;
}

/** Semelhança com cada sinal, de -1 a 1, na ordem de `sinais`. */
export function notas({ pesos: p, sinais }: Treinado, qs: Quadro[]): number[] {
  let x = linear(preparar(qs), F, C, p['i.w'], p['i.b']);
  for (let k = 0; k < T; k++) { // LayerNorm
    const l = x.subarray(k * C, (k + 1) * C);
    const m = l.reduce((s, v) => s + v, 0) / C, d = Math.sqrt(l.reduce((s, v) => s + (v - m) ** 2, 0) / C + 1e-5);
    for (let i = 0; i < C; i++) l[i] = gelu((l[i] - m) / d * p['n.w'][i] + p['n.b'][i]);
  }
  DILATACAO.forEach((dil, n) => {
    const w = p[`${n}.t.w`], b = p[`${n}.t.b`], y = new Float32Array(T * C);
    for (let k = 0; k < T; k++) for (let c = 0; c < C; c++) { // convolução no tempo, canal por canal
      let s = b[c];
      for (let j = 0; j < 7; j++) { const q = k + (j - 3) * dil; if (q >= 0 && q < T) s += w[c * 7 + j] * x[q * C + c]; }
      y[k * C + c] = s;
    }
    const z = linear(linear(y, C, 2 * C, p[`${n}.a.w`], p[`${n}.a.b`]).map(gelu), 2 * C, C, p[`${n}.f.w`], p[`${n}.f.b`]);
    x = x.map((v, i) => v + z[i]);
  });
  const resumo = new Float32Array(2 * C).fill(-Infinity, C);
  for (let k = 0; k < T; k++) for (let c = 0; c < C; c++) {
    const v = x[k * C + c];
    resumo[c] += v / T;
    resumo[C + c] = Math.max(resumo[C + c], v);
  }
  const e = linear(resumo, 2 * C, 96, p['e.w'], p['e.b']), tam = Math.hypot(...e) || 1;
  return [...linear(e, 96, sinais.length, p['s.w'])].map(v => v / tam);
}

/** Os sinais mais parecidos. Sempre aponta algum, mesmo que o sinal não seja um dos 20. */
export function adivinharTreinado(m: Treinado, qs: Quadro[], quantos = 2): string[] {
  const n = notas(m, qs);
  return m.sinais.map((s, i) => [s, n[i]] as const).sort((a, b) => b[1] - a[1]).slice(0, quantos).map(([s]) => s);
}

/** Pesos guardados em 16 bits, um tensor depois do outro. */
export function montar(receita: Receita, bytes: ArrayBuffer): Treinado {
  const total = receita.tensores.reduce((s, t) => s + t.n, 0);
  if (bytes.byteLength !== total * 2) throw new Error('O modelo treinado veio incompleto.');
  const v = new DataView(bytes), pesos: Pesos = {};
  let i = 0;
  for (const { nome, n, escala } of receita.tensores) pesos[nome] = Float32Array.from({ length: n }, () => v.getInt16(2 * i++, true) * escala);
  return { sinais: receita.sinais, pesos };
}

export async function carregar(): Promise<Treinado> {
  const baixar = async (f: string) => {
    const r = await fetch(new URL(`modelo/${f}`, document.baseURI));
    if (!r.ok) throw new Error(`Não consegui baixar o modelo treinado: ${r.status}`);
    return r;
  };
  const [receita, bytes] = await Promise.all([baixar('minds.json').then(r => r.json() as Promise<Receita>), baixar('minds.bin').then(r => r.arrayBuffer())]);
  return montar(receita, bytes);
}
