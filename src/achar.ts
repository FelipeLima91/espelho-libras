/**
 * Acha sinais conhecidos dentro de um vídeo longo. Puro: sem DOM e sem MediaPipe.
 * Cada gravação desliza pelo vídeo (DTW com começo e fim livres). O resultado é um palpite: quem confirma é a pessoa.
 */
import { espelhar, medirMao, type Amostra, type MedidaMao, type Quadro } from './core';

export interface Achado { sinal: string; ini: number; fim: number; custo: number }
type Linha = [MedidaMao | null, MedidaMao | null];
interface Modelo { sinal: string; linhas: Linha[]; pesos: [number, number]; duracao: number }

/**
 * Custo até onde vale perguntar. Em vídeos montados com gravações reais, 0,7 achou 13 de 15 sinais da mesma pessoa e
 * 49 de 79 de pessoas fora do banco, com 11 enganos. Folgado de propósito: a pessoa confirma cada um.
 */
export const LIMITE = 0.7;
/** Gravações de cada sinal usadas na busca: mais que isso só demora. */
const POR_SINAL = 4;
/** Só a parte com a mão no alto: subir e baixar a mão não acontece no meio de uma frase. */
const ALTO_Y = 0.55;
const PARADA_Y = 0.8;
const SEM_MAO = 1.5;
/** O trecho pode ser mais rápido ou mais lento que a gravação, dentro destes limites. */
const RITMO = [0.4, 2.2];
const QUADROS_MAX = 24;

const medir = (qs: Quadro[]): Linha[] => qs.map(q => [medirMao(q.d), medirMao(q.e)]);
const altura = (l: Linha) => Math.min(l[0]?.loc[1] ?? 9, l[1]?.loc[1] ?? 9);

function prepararModelo(sinal: string, qs: Quadro[]): Modelo | null {
  const todas = medir(qs), ini = todas.findIndex(l => altura(l) < ALTO_Y), fim = todas.findLastIndex(l => altura(l) < ALTO_Y);
  const [a, b] = fim - ini >= 4 ? [ini, fim] : [0, todas.length - 1];
  const n = Math.min(QUADROS_MAX, b - a + 1);
  const linhas = Array.from({ length: n }, (_, k) => todas[a + Math.round(k * (b - a) / (n - 1))]);
  const conta = [0, 1].map(m => {
    const v = linhas.flatMap(l => l[m] ? [l[m].loc[1]] : []).sort((x, y) => x - y);
    return v.length > n / 2 && v[v.length >> 1] < PARADA_Y ? v.length : 0;
  });
  const soma = conta[0] + conta[1];
  return soma && n >= 5 ? { sinal, linhas, pesos: [conta[0] / soma, conta[1] / soma], duracao: qs[b].t - qs[a].t } : null;
}

function custoMao(a: MedidaMao | null, b: MedidaMao | null): number {
  if (!a || !b) return SEM_MAO;
  let cfg = 0;
  for (let i = 0; i < a.cfg.length; i++) cfg += Math.abs(a.cfg[i] - b.cfg[i]);
  const ori = (2 - a.ap[0] * b.ap[0] - a.ap[1] * b.ap[1] - a.ap[2] * b.ap[2] - a.no[0] * b.no[0] - a.no[1] * b.no[1] - a.no[2] * b.no[2]) / 2;
  return 1.5 * cfg / a.cfg.length + ori + 1.5 * Math.hypot(a.loc[0] - b.loc[0], a.loc[1] - b.loc[1]);
}

/** Melhor trecho terminando em cada quadro do vídeo, se o custo passar do limite. */
function deslizar(m: Modelo, video: Linha[], t: number[], limite: number): Achado[] {
  const V = video.length, r: Achado[] = [];
  let D = new Float64Array(V + 1), L = new Float64Array(V + 1), I = Int32Array.from({ length: V + 1 }, (_, j) => j);
  for (const l of m.linhas) {
    const d = new Float64Array(V + 1).fill(Infinity), n = new Float64Array(V + 1), ini = new Int32Array(V + 1);
    for (let j = 1; j <= V; j++) {
      const v = video[j - 1];
      const c = (m.pesos[0] && m.pesos[0] * custoMao(l[0], v[0])) + (m.pesos[1] && m.pesos[1] * custoMao(l[1], v[1]));
      if (D[j - 1] <= D[j] && D[j - 1] <= d[j - 1]) { d[j] = D[j - 1] + c; n[j] = L[j - 1] + 1; ini[j] = I[j - 1]; }
      else if (D[j] <= d[j - 1]) { d[j] = D[j] + c; n[j] = L[j] + 1; ini[j] = I[j]; }
      else { d[j] = d[j - 1] + c; n[j] = n[j - 1] + 1; ini[j] = ini[j - 1]; }
    }
    D = d; L = n; I = ini;
  }
  for (let j = 1; j <= V; j++) {
    const custo = D[j] / L[j], ini = t[Math.min(I[j], j - 1)], fim = t[j - 1], ritmo = (fim - ini) / (m.duracao || 1);
    if (custo < limite && ritmo >= RITMO[0] && ritmo <= RITMO[1]) r.push({ sinal: m.sinal, ini, fim, custo });
  }
  return r;
}

/** `video` já na unidade do app (`escalar`). Devolve os trechos em ordem de tempo, sem dois no mesmo lugar. */
export function achar(banco: readonly Pick<Amostra, 'sinal' | 'quadros'>[], video: Quadro[], limite = LIMITE): Achado[] {
  const linhas = medir(video), t = video.map(q => q.t), usados = new Map<string, number>(), todos: Achado[] = [];
  for (const a of [...banco].reverse()) { // as mais novas primeiro
    const n = usados.get(a.sinal) ?? 0;
    if (n >= POR_SINAL) continue;
    usados.set(a.sinal, n + 1);
    for (const qs of [a.quadros, espelhar(a.quadros)]) { const m = prepararModelo(a.sinal, qs); if (m) todos.push(...deslizar(m, linhas, t, limite)); }
  }
  const ficam: Achado[] = [];
  for (const a of todos.sort((x, y) => x.custo - y.custo))
    if (ficam.every(f => Math.min(a.fim, f.fim) - Math.max(a.ini, f.ini) < 0.3 * Math.min(a.fim - a.ini, f.fim - f.ini))) ficam.push(a);
  return ficam.sort((x, y) => x.ini - y.ini);
}
