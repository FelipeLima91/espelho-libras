/**
 * Lê mapas de marcação feitos por outros programas (MediaPipe) e devolve gravações no formato do app.
 * Puro: sem DOM. Aceita vários jeitos de organizar o JSON; o que não reconhece, `estrutura` descreve sem mostrar valores.
 */
import { INDICE_ROSTO, lerQuadro, normalizar, perdeuMaos, sinalDoArquivo, type Ponto, type Pontos, type Quadro, type QuadroBruto } from './core';

/** `pessoa` é o texto que veio no arquivo, só para separar uma da outra: troque por código antes de guardar. */
export interface Mapa { sinal: string; pessoa: string | null; quadros: Quadro[] }
export interface Leitura {
  mapas: Mapa[];
  /** Por que cada sequência ficou de fora. */
  semOmbros: number; semMaos: number; longos: number;
  /** O arquivo não diz, e a resposta muda o resultado. */
  faltaFormato: boolean; faltaRitmo: boolean;
  semProfundidade: boolean;
  /** Sequências em que o arquivo chama de direita a mão esquerda da pessoa. */
  maosTrocadas: number;
}
/** O que a pessoa responde quando o arquivo não diz: largura dividida pela altura e quadros por segundo. */
export interface Ajustes { formato: number; ritmo: number }

type Obj = Record<string, unknown>;
interface Contexto { sinal: string; pessoa: string | null; ritmo: number; formato: number }
interface Lido { p: Pontos; d: Pontos; e: Pontos; f: Pontos; t: number | null; nosso: boolean }

export const MAXIMO_S = 15;
const NOMES = {
  p: ['poselandmarks', 'pose', 'body', 'corpo'],
  d: ['righthandlandmarks', 'righthand', 'handright', 'rhand', 'maodireita', 'mãodireita'],
  e: ['lefthandlandmarks', 'lefthand', 'handleft', 'lhand', 'maoesquerda', 'mãoesquerda'],
  f: ['facelandmarks', 'face', 'rosto'],
  t: ['t', 'time', 'timestamp', 'timestampms', 'tempo'],
  sinal: ['sinal', 'sign', 'gloss', 'glosa', 'word', 'palavra', 'label', 'class', 'classe', 'classname', 'rotulo', 'rótulo'],
  pessoa: ['pessoa', 'signer', 'signerid', 'sinalizador', 'participant', 'participantid', 'person', 'personid', 'subject', 'informante'],
  ritmo: ['fps', 'framerate', 'qps'],
  largura: ['width', 'largura', 'imagewidth', 'videowidth'],
  altura: ['height', 'altura', 'imageheight', 'videoheight'],
};
/** Chaves que só organizam o arquivo: nunca são o nome do sinal. */
const ORGANIZA = /^(frames?|quadros|brutos|landmarks?|keypoints|pontos|data|dados|dataset|samples?|amostras|videos?|sequences?|sequencias?|sequências?|recordings?|gravacoes|gravações|items?|itens|results?|annotations?|metadata|info|train|test|val|holistic)$/i;
const PESSOA = /^(pessoa|person|signer|participant|informante|sinalizador|subject)[\s_-]*\w+$/i;

const limpa = (k: string) => k.toLowerCase().replace(/[\s_-]/g, '');
const ehObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);
function pegar(o: Obj, nomes: readonly string[]): unknown {
  for (const k of Object.keys(o)) if (nomes.includes(limpa(k))) return o[k];
  return undefined;
}
const tem = (o: Obj, nomes: readonly string[]) => Object.keys(o).some(k => nomes.includes(limpa(k)));
const texto = (x: unknown) => typeof x === 'string' ? x.trim() : typeof x === 'number' ? String(x) : '';
const positivo = (x: unknown) => Number(x) > 0 && Number.isFinite(Number(x)) ? Number(x) : 0;
const mediana = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
const ehNumero = (x: unknown) => typeof x === 'number' || x === null;

/** Pontos de uma parte do corpo. `undefined`: não é uma lista de pontos com um destes tamanhos. `null`: parte não vista. */
function pontos(x: unknown, quantos: readonly number[]): Pontos | undefined {
  if (x === null) return null;
  if (ehObj(x)) { const l = pegar(x, ['landmark', 'landmarks', 'points', 'keypoints']); return l === undefined ? undefined : pontos(l, quantos); }
  if (!Array.isArray(x)) return undefined;
  if (!x.length) return null;
  let l: Ponto[];
  if (x.every(ehNumero)) { // tudo em uma fila só
    const n = quantos.find(q => [3, 4, 2, 5].some(c => q * c === x.length));
    if (!n) return undefined;
    const c = x.length / n;
    l = Array.from({ length: n }, (_, i) => [Number(x[i * c] ?? NaN), Number(x[i * c + 1] ?? NaN), c > 2 ? Number(x[i * c + 2] ?? NaN) : 0]);
  } else {
    if (x.length === 1) return pontos(x[0], quantos); // uma lista por pessoa vista, com uma pessoa só
    if (!quantos.includes(x.length)) return undefined;
    l = [];
    for (const q of x) {
      if (Array.isArray(q) && q.length >= 2 && q.length <= 5 && q.every(ehNumero)) l.push([Number(q[0] ?? NaN), Number(q[1] ?? NaN), q.length > 2 ? Number(q[2] ?? NaN) : 0]);
      else if (ehObj(q) && 'x' in q && 'y' in q) l.push([Number(q.x ?? NaN), Number(q.y ?? NaN), Number(q.z ?? 0)]);
      else return undefined;
    }
  }
  // Muitos programas enchem de zeros a parte que não foi vista.
  return l.every(q => q.every(Number.isFinite)) && l.some(q => q[0] || q[1]) ? l : null;
}

const MAO = [21], ROSTO = [468, 478];
/** Quadro em uma fila só, sem nomes: as ordens mais comuns do MediaPipe Holistic. */
function quadroEmFila(x: unknown[]): Lido | undefined {
  const fila = x.every(ehNumero) ? x : x.every(q => Array.isArray(q) && q.length === 3 && q.every(ehNumero)) && (x.length === 543 || x.length === 75) ? x.flat() : null;
  if (!fila) return undefined;
  const corte = (ini: number, n: number, l: readonly number[]) => pontos(fila.slice(ini, ini + n), l) ?? null;
  const base = { t: null, nosso: false };
  switch (fila.length) {
    case 1662: return { ...base, p: corte(0, 132, [33]), f: corte(132, 1404, ROSTO), e: corte(1536, 63, MAO), d: corte(1599, 63, MAO) };
    case 1629: return { ...base, f: corte(0, 1404, ROSTO), e: corte(1404, 63, MAO), p: corte(1467, 99, [33]), d: corte(1566, 63, MAO) };
    case 258: return { ...base, p: corte(0, 132, [33]), e: corte(132, 63, MAO), d: corte(195, 63, MAO), f: null };
    case 225: return { ...base, p: corte(0, 99, [33]), e: corte(99, 63, MAO), d: corte(162, 63, MAO), f: null };
  }
  return undefined;
}

function quadro(x: unknown): Lido | undefined {
  if (x === null) return { p: null, d: null, e: null, f: null, t: null, nosso: false };
  if (Array.isArray(x)) return quadroEmFila(x);
  if (!ehObj(x)) return undefined;
  const tempo = pegar(x, NOMES.t), t = typeof tempo === 'number' && Number.isFinite(tempo) ? tempo : null;
  if ('p' in x && ('d' in x || 'e' in x)) { // o formato do app, com 7 pontos do corpo e 56 do rosto
    const p = pontos(x.p, [7]), d = pontos(x.d ?? null, MAO), e = pontos(x.e ?? null, MAO);
    const f = pontos(x.f ?? null, [Object.keys(INDICE_ROSTO).length]) ?? null;
    return p === undefined || d === undefined || e === undefined ? undefined : { p, d, e, f, t, nosso: true };
  }
  if (!tem(x, NOMES.p) && !tem(x, NOMES.d) && !tem(x, NOMES.e)) {
    const dentro = pegar(x, ['landmarks', 'keypoints', 'holistic', 'results', 'result', 'data', 'pontos']);
    const q = dentro === undefined || dentro === null ? undefined : quadro(dentro);
    return q && { ...q, t: t ?? q.t };
  }
  const p = pontos(pegar(x, NOMES.p) ?? null, [33]), d = pontos(pegar(x, NOMES.d) ?? null, MAO), e = pontos(pegar(x, NOMES.e) ?? null, MAO);
  return p === undefined || d === undefined || e === undefined ? undefined : { p, d, e, f: pontos(pegar(x, NOMES.f) ?? null, ROSTO) ?? null, t, nosso: false };
}

/** Lista de quadros, se `x` for uma: [quadro, ...], { "0": quadro, ... } ou { pose: [...], left_hand: [...] }. */
function sequencia(x: unknown): Lido[] | null {
  let l: unknown[];
  if (Array.isArray(x)) l = x;
  else if (!ehObj(x)) return null;
  else if (Object.keys(x).length > 1 && Object.keys(x).every(k => /\d+$/.test(k))) l = Object.keys(x).sort((a, b) => Number(a.match(/\d+$/)![0]) - Number(b.match(/\d+$/)![0])).map(k => x[k]);
  else {
    const c = { pose: pegar(x, NOMES.p), right_hand: pegar(x, NOMES.d), left_hand: pegar(x, NOMES.e), face: pegar(x, NOMES.f), t: pegar(x, NOMES.t) };
    const n = Math.max(...[c.pose, c.right_hand, c.left_hand].map(v => Array.isArray(v) ? v.length : 0));
    if (n < 2 || quadro(x)) return null;
    l = Array.from({ length: n }, (_, i) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Array.isArray(v) ? v[i] : null])));
  }
  const amostra = l.filter(q => q !== null).slice(0, 5);
  if (!amostra.length || !amostra.every(q => quadro(q))) return null;
  return l.map(q => quadro(q) ?? quadro(null)!);
}

/** Tempo em milissegundos, mesmo quando o arquivo usa segundos ou microssegundos. */
function emMs(t: number[]): number[] | null {
  const passos = t.slice(1).map((v, i) => v - t[i]);
  if (!passos.length || passos.some(v => v < 0)) return null;
  const m = mediana(passos);
  if (!(m > 0) || m === 1) return null; // 1 em 1 é o número do quadro, não o tempo
  const k = m < 1 ? 1000 : m > 2000 ? 0.001 : 1;
  return t.map(v => v * k);
}

/** A mão tem de estar perto do punho do mesmo lado. Serve para achar arquivos com os lados trocados. */
function trocadas(qs: readonly QuadroBruto[]): boolean {
  let certo = 0, errado = 0;
  for (const q of qs) for (const [mao, seu, outro] of [[q.d, 6, 5], [q.e, 5, 6]] as const) {
    if (!mao || !q.p) continue;
    const longe = (i: number) => Math.hypot(mao[0][0] - q.p![i][0], mao[0][1] - q.p![i][1]);
    certo += longe(seu); errado += longe(outro);
  }
  return certo > 2 * errado;
}

export function lerMapas(json: unknown, arquivo: string, aj: Ajustes): Leitura {
  const r: Leitura = { mapas: [], semOmbros: 0, semMaos: 0, longos: 0, faltaFormato: false, faltaRitmo: false, semProfundidade: false, maosTrocadas: 0 };

  function juntar(lidos: Lido[], c: Contexto) {
    const comCorpo = lidos.filter(q => q.p), comMao = lidos.filter(q => q.d || q.e);
    if (!comMao.length) { r.semMaos++; return; }
    if (!comCorpo.length) { r.semOmbros++; return; }
    const nosso = lidos.some(q => q.nosso), pixels = mediana(comCorpo.map(q => Math.abs(q.p![1][0]))) > 5;
    const tempos = lidos.every(q => q.t !== null) ? emMs(lidos.map(q => q.t!)) : null;
    const semFormato = !nosso && !pixels && !c.formato;
    const formato = nosso || pixels ? 1 : c.formato || aj.formato;
    let brutos = lidos.map((q, i): QuadroBruto => {
      const t = tempos ? tempos[i] : i * 1000 / (c.ritmo || aj.ritmo);
      if (q.nosso) return { t, p: q.p, d: q.d, e: q.e, f: q.f };
      const marcos = (l: Pontos) => l?.map(([x, y, z]) => ({ x, y, z }));
      return lerQuadro({ poseLandmarks: marcos(q.p), rightHandLandmarks: marcos(q.d), leftHandLandmarks: marcos(q.e), faceLandmarks: marcos(q.f) }, t, formato);
    });
    const troca = trocadas(brutos);
    if (troca) brutos = brutos.map(q => ({ ...q, d: q.e, e: q.d }));
    const quadros = normalizar(brutos);
    if (!tempos && !c.ritmo) r.faltaRitmo = true;
    if (!quadros || perdeuMaos(quadros)) { r.semMaos++; return; }
    if (quadros[quadros.length - 1].t > MAXIMO_S * 1000) { r.longos++; return; }
    if (semFormato) r.faltaFormato = true;
    if (troca) r.maosTrocadas++;
    if (comMao.every(q => [...q.d ?? [], ...q.e ?? []].every(p => !p[2]))) r.semProfundidade = true;
    r.mapas.push({ sinal: (c.sinal || sinalDoArquivo(arquivo)).replace(/\s+/g, ' ').toLowerCase().slice(0, 200), pessoa: c.pessoa, quadros });
  }

  function visitar(x: unknown, c: Contexto, fundo: number) {
    if (fundo > 12 || !x || typeof x !== 'object') return;
    if (ehObj(x)) {
      const largura = positivo(pegar(x, NOMES.largura)), altura = positivo(pegar(x, NOMES.altura));
      c = {
        sinal: texto(pegar(x, NOMES.sinal)) || c.sinal,
        pessoa: texto(pegar(x, NOMES.pessoa)) || c.pessoa,
        ritmo: positivo(pegar(x, NOMES.ritmo)) || c.ritmo,
        formato: largura && altura ? largura / altura : c.formato,
      };
      // Dados do vídeo em um bloco à parte: { metadata: { fps, label }, frames: [...] }
      for (const k of ['metadata', 'info', 'meta']) { const m = x[k]; if (ehObj(m)) {
        const l = positivo(pegar(m, NOMES.largura)), a = positivo(pegar(m, NOMES.altura));
        c = { sinal: c.sinal || texto(pegar(m, NOMES.sinal)), pessoa: c.pessoa || texto(pegar(m, NOMES.pessoa)) || null, ritmo: c.ritmo || positivo(pegar(m, NOMES.ritmo)), formato: c.formato || (l && a ? l / a : 0) };
      } }
    }
    const qs = sequencia(x);
    if (qs) {
      const primeiro = Array.isArray(x) ? x.find(ehObj) : null;
      juntar(qs, c.sinal || !primeiro ? c : { ...c, sinal: texto(pegar(primeiro, NOMES.sinal)) });
      return;
    }
    if (Array.isArray(x)) { for (const y of x) visitar(y, c, fundo + 1); return; }
    for (const [k, v] of Object.entries(x)) {
      if (!v || typeof v !== 'object') continue;
      if (PESSOA.test(k)) visitar(v, { ...c, pessoa: k }, fundo + 1);
      else visitar(v, c.sinal || ORGANIZA.test(k) ? c : { ...c, sinal: sinalDoArquivo(k) }, fundo + 1);
    }
  }
  visitar(json, { sinal: '', pessoa: null, ritmo: 0, formato: 0 }, 0);
  return r;
}

/** JSON comum ou um JSON por linha. */
export function abrirJson(t: string): unknown {
  try { return JSON.parse(t); } catch (e) {
    const linhas = t.split('\n').filter(l => l.trim());
    if (linhas.length < 2) throw e;
    return linhas.map(l => JSON.parse(l) as unknown);
  }
}

/** Como o arquivo é por dentro, sem nenhum valor: serve para adaptar o leitor a um formato novo. */
export function estrutura(x: unknown, fundo = 0): string {
  if (Array.isArray(x)) return x.every(ehNumero) && x.length ? `[${x.length} números]` : `[${x.length}${x.length && fundo < 6 ? ` x ${estrutura(x[0], fundo + 1)}` : ''}]`;
  if (!ehObj(x)) return x === null ? 'vazio' : typeof x === 'number' ? 'número' : typeof x === 'string' ? 'texto' : 'sim/não';
  const k = Object.keys(x);
  return fundo >= 6 ? '{...}' : `{ ${k.slice(0, 12).map(c => `${c.slice(0, 40)}: ${estrutura(x[c], fundo + 1)}`).join(', ')}${k.length > 12 ? `, e mais ${k.length - 12}` : ''} }`;
}
