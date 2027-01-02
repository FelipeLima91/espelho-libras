/**
 * Núcleo: normalização, medidas e comparação de sinais.
 * Sem DOM e sem MediaPipe, para poder ser testado com dados sintéticos.
 */

export type Ponto = [x: number, y: number, z: number];
export type Pontos = Ponto[] | null;

/** Um quadro. d = mão direita da pessoa, e = mão esquerda. */
export interface QuadroBruto { t: number; p: Pontos; d: Pontos; e: Pontos; f: Pontos }
export interface Quadro extends QuadroBruto { p: Ponto[] }

/** De onde veio: gravada por nós, de outros com licença que permite vender, ou de outros só para estudo. */
export const FONTES = ['nossa', 'livre', 'pesquisa'] as const;
export type Fonte = typeof FONTES[number];

/** Código sorteado para quem faz os sinais. Nunca um nome: só serve para saber que duas gravações são de pessoas diferentes. */
export const novoCodigo = (): string => `p${crypto.randomUUID().slice(0, 8)}`;
export const ehCodigo = (p: unknown): p is string => typeof p === 'string' && /^p[0-9a-f]{8}$/.test(p);

/** Troca nomes por códigos. A mesma pessoa recebe sempre o mesmo código em `trocas`. */
export function semNome(a: Amostra, trocas: Map<string, string>): Amostra {
  if (a.pessoa === undefined || ehCodigo(a.pessoa)) return a;
  if (!trocas.has(a.pessoa)) trocas.set(a.pessoa, novoCodigo());
  return { ...a, pessoa: trocas.get(a.pessoa) };
}

/** `pessoa` é o código de quem fez o sinal. Gravações antigas não têm `pessoa` nem `fonte`. */
export interface Amostra { id: string; sinal: string; origem: 'camera' | 'video'; data: string; quadros: Quadro[]; pessoa?: string; fonte?: Fonte }

interface Marco { x: number; y: number; z?: number }
export interface ResultadoHolistic {
  poseLandmarks?: Marco[];
  rightHandLandmarks?: Marco[];
  leftHandLandmarks?: Marco[];
  faceLandmarks?: Marco[];
}

/** Notas de 0 a 100. `exp` é experimental e não entra em `total`. */
export interface Resultado { maos: boolean; cfg: number; ori: number; loc: number; mov: number; exp: number | null; total: number }

type Lado = 'd' | 'e';
type Notas = Record<'cfg' | 'ori' | 'loc' | 'mov', number>;
export interface MedidaMao { cfg: number[]; ap: Ponto; no: Ponto; loc: [number, number] }
interface Medidas {
  mao: Record<Lado, (MedidaMao | null)[]>;
  ativa: Record<Lado, boolean>;
  centro: Record<Lado, [number, number]>;
  rosto: (number[] | null)[];
  sorriso: number | null;
}

/** Nariz, ombros, cotovelos e punhos (índices do Pose). */
const POSE = [0, 11, 12, 13, 14, 15, 16];

/** Linhas do rosto (índices do Face Mesh). */
export const LINHAS_ROSTO = [
  [70, 63, 105, 66, 107], [300, 293, 334, 296, 336],
  [33, 160, 159, 158, 133, 153, 145, 144, 33], [263, 387, 386, 385, 362, 380, 374, 373, 263],
  [61, 40, 0, 270, 291, 321, 17, 91, 61], [78, 81, 13, 311, 308, 402, 14, 178, 78],
  [10, 297, 389, 454, 361, 365, 152, 136, 132, 234, 162, 67, 10], [168, 1],
];
const ROSTO = [...new Set(LINHAS_ROSTO.flat())];
/** Índice do Face Mesh -> posição na lista salva. */
export const INDICE_ROSTO: Record<number, number> = Object.fromEntries(ROSTO.map((v, i) => [v, i]));

/**
 * Distância em que a nota de cada parâmetro cai para cerca de 50.
 * Valores iniciais, ajustados com dados sintéticos. PRECISAM de calibração com Libras real.
 * Só `boca` veio de gravações reais: 18, de uma pessoa. Repetições do mesmo sinal diferem
 * até 0,03 em `sorriso`; rosto neutro contra sorriso forte, 0,11 ou mais.
 */
export const TOLERANCIA = { cfg: 0.34, ori: 0.42, loc: 0.55, mov: 0.27, exp: 0.2, boca: 0.08 };

/** Daqui para cima é sorriso claro: sorrir mais que o modelo não tira nota. */
const SORRISO_CLARO = 0.68;

const N = 32; // quadros após reamostragem
const PRESENCA_MINIMA = 0.4; // fração de quadros para a mão contar como usada
/**
 * Mão parada embaixo, fora do sinal: punho abaixo de `y` e quase sem subir nem descer (em larguras de ombro).
 * Nas gravações reais, a mão parada fica em 0,89 a 0,93 e varia até 0,04; a mão baixa de um sinal, em 0,71 e 0,11.
 */
const REPOUSO = { y: 0.8, variacao: 0.08 };
/** Punho abaixo daqui no começo ou no fim: a mão ainda está subindo ou já desceu. De 0,65 a 0,75 o acerto foi igual. */
const ESPERA_Y = 0.7;
/** A câmera perdeu as mãos: nem a mão mais vista aparece nesta parte dos quadros. Uma mão bem vista já basta para comparar. */
const VISTA_MINIMA = 0.5;
/** Desconto quando a tentativa usa mais mãos que o modelo. Pequeno, porque a câmera pode ter perdido uma no modelo. */
const MAO_A_MAIS = 0.95;
const FALHA_MAXIMA_MS = 400; // sumiço da mão tolerado dentro de um sinal
const LADOS: Lado[] = ['d', 'e'];

const mediana = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
const media = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const dist = (a: Ponto, b: Ponto) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sub = (a: Ponto, b: Ponto): Ponto => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (v: Ponto): Ponto => { const n = Math.hypot(...v) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
const dot = (a: Ponto, b: Ponto) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Ponto, b: Ponto): Ponto => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Resultado do MediaPipe -> quadro bruto, com a proporção da imagem corrigida. */
export function lerQuadro(r: ResultadoHolistic, t: number, proporcao: number): QuadroBruto {
  const ler = (l: Marco[] | undefined, idx?: number[]): Pontos =>
    l ? (idx ? idx.map(i => l[i]) : l.slice(0, 21)).map((q): Ponto => [q.x * proporcao, q.y, (q.z ?? 0) * proporcao]) : null;
  return { t, p: ler(r.poseLandmarks, POSE), d: ler(r.rightHandLandmarks), e: ler(r.leftHandLandmarks), f: ler(r.faceLandmarks, ROSTO) };
}

/**
 * Recorta o sinal e normaliza: origem no meio dos ombros, 1000 = largura dos ombros.
 * Devolve null quando o rastreio não serve para comparar.
 */
export function normalizar(brutos: QuadroBruto[]): Quadro[] | null {
  const qs = brutos.filter((q): q is Quadro => q.p !== null);

  // Maior trecho com mão visível, aceitando falhas curtas.
  type Trecho = { ini: number; fim: number; n: number };
  let maior: Trecho | null = null, atual: Trecho | null = null;
  for (let i = 0; i < qs.length; i++) {
    if (!qs[i].d && !qs[i].e) continue;
    if (atual && qs[i].t - qs[atual.fim].t <= FALHA_MAXIMA_MS) { atual.fim = i; atual.n++; }
    else atual = { ini: i, fim: i, n: 1 };
    if (!maior || atual.n > maior.n) maior = atual;
  }
  if (!maior || maior.n < 6) return null;
  const r = escalar(qs.slice(maior.ini, maior.fim + 1));
  if (!r) return null;
  const m = medir(r);
  return m.ativa.d || m.ativa.e ? r : null;
}

/** Só muda a unidade, sem recortar: origem no meio dos ombros, 1000 = largura dos ombros, tempo a partir de zero. */
export function escalar(qs: Quadro[]): Quadro[] | null {
  if (!qs.length) return null;
  const cx = mediana(qs.map(q => (q.p[1][0] + q.p[2][0]) / 2));
  const cy = mediana(qs.map(q => (q.p[1][1] + q.p[2][1]) / 2));
  const s = mediana(qs.map(q => Math.hypot(q.p[1][0] - q.p[2][0], q.p[1][1] - q.p[2][1])));
  if (!(s > 0.02)) return null;

  const pt = (q: Ponto): Ponto => [Math.round((q[0] - cx) / s * 1000), Math.round((q[1] - cy) / s * 1000), Math.round(q[2] / s * 1000)];
  const l = (x: Pontos) => x && x.map(pt);
  const t0 = qs[0].t;
  return qs.map((q): Quadro => ({ t: Math.round(q.t - t0), p: q.p.map(pt), d: l(q.d), e: l(q.e), f: l(q.f) }));
}

/** Troca esquerda e direita, para comparar destros com canhotos. */
export function espelhar(qs: Quadro[]): Quadro[] {
  const m = (l: Ponto[]) => l.map((q): Ponto => [-q[0], q[1], q[2]]);
  const o = (l: Pontos) => l && m(l);
  return qs.map(q => { const p = m(q.p); return { t: q.t, p: [0, 2, 1, 4, 3, 6, 5].map(i => p[i]), d: o(q.e), e: o(q.d), f: o(q.f) }; });
}

export function medirMao(h: Pontos): MedidaMao | null {
  if (!h) return null;
  const palma = dist(h[0], h[9]) || 1, pontas = [4, 8, 12, 16, 20];
  return {
    cfg: [
      ...pontas.map(i => dist(h[i], h[0]) / palma),
      ...[0, 1, 2, 3].map(i => dist(h[pontas[i]], h[pontas[i + 1]]) / palma),
      dist(h[4], h[17]) / palma,
    ],
    ap: unit(sub(h[9], h[0])), // para onde a mão aponta
    no: unit(cross(sub(h[5], h[0]), sub(h[17], h[0]))), // para onde a palma vira
    loc: [h[0][0] / 1000, h[0][1] / 1000],
  };
}

function medirRosto(f: Pontos): number[] | null {
  if (!f) return null;
  const g = (i: number) => f[INDICE_ROSTO[i]], olhos = dist(g(33), g(263)) || 1;
  return [
    dist(g(13), g(14)), dist(g(61), g(291)), // boca: abertura e largura
    dist(g(105), g(159)), dist(g(334), g(386)), // sobrancelhas
    dist(g(159), g(145)), dist(g(386), g(374)), // olhos
    g(263)[1] - g(33)[1], g(1)[0] - (g(33)[0] + g(263)[0]) / 2, // inclinação e giro da cabeça
  ].map(v => v / olhos);
}

/** Largura da boca mais o quanto os cantos sobem. Mediana da gravação, para ignorar piscadas do rastreio. */
function medirSorriso(qs: Quadro[]): number | null {
  const v = qs.flatMap(({ f }) => {
    if (!f) return [];
    const g = (i: number) => f[INDICE_ROSTO[i]], plano = (a: Ponto, b: Ponto) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const cantos = (g(13)[1] + g(14)[1] - g(61)[1] - g(291)[1]) / 2;
    return [(plano(g(61), g(291)) + cantos) / (plano(g(33), g(263)) || 1)];
  });
  return v.length > qs.length / 2 ? Math.min(mediana(v), SORRISO_CLARO) : null;
}

/** Completa falhas de até 4 quadros com o vizinho mais próximo. */
function preencher<T>(l: (T | null)[]): (T | null)[] {
  const r = [...l];
  for (let i = 0; i < r.length; i++) {
    if (r[i]) continue;
    let j = i;
    while (j < r.length && !r[j]) j++;
    if (i && j < r.length && j - i <= 4) {
      const antes = r[i - 1], depois = r[j];
      for (let k = i; k < j; k++) r[k] = k - i < j - k ? antes : depois;
    }
    i = j;
  }
  return r;
}

/** Tira o começo e o fim em que nenhuma mão subiu ainda: esperar ou baixar a mão não é parte do sinal. */
function cortarEspera(qs: Quadro[]): Quadro[] {
  const subiu = (q: Quadro) => LADOS.some(k => { const h = q[k]; return h !== null && h[0][1] < ESPERA_Y * 1000; });
  const r = qs.slice(Math.max(0, qs.findIndex(subiu)), qs.findLastIndex(subiu) + 1);
  return r.length < 6 ? qs : r.map(q => ({ ...q, t: q.t - r[0].t }));
}

/** Diz se o rastreio perdeu as mãos em boa parte do sinal. Aí a nota fala da câmera, não da pessoa. */
export function perdeuMaos(quadros: Quadro[]): boolean {
  const qs = cortarEspera(quadros);
  return LADOS.every(k => qs.filter(q => q[k] !== null).length / qs.length < VISTA_MINIMA);
}

function medir(inteiro: Quadro[]): Medidas {
  const qs = cortarEspera(inteiro), dur = qs[qs.length - 1].t || 1;
  const idx = Array.from({ length: N }, (_, k) => {
    const t = dur * k / (N - 1);
    let i = 0;
    while (i < qs.length - 1 && Math.abs(qs[i + 1].t - t) <= Math.abs(qs[i].t - t)) i++;
    return i;
  });
  const lado = (k: Lado) => { const l = preencher(qs.map(q => medirMao(q[k]))); return idx.map(i => l[i]); };
  const mao = { d: lado('d'), e: lado('e') };
  const vistas = (k: Lado) => mao[k].filter((m): m is MedidaMao => m !== null);
  const centro = (k: Lado): [number, number] => { const v = vistas(k); return v.length ? [media(v.map(m => m.loc[0])), media(v.map(m => m.loc[1]))] : [0, 0]; };
  const presente = (k: Lado) => vistas(k).length / N >= PRESENCA_MINIMA;
  const parada = (k: Lado) => {
    const y = vistas(k).map(m => m.loc[1]).sort((a, b) => a - b), em = (f: number) => y[Math.floor(f * (y.length - 1))];
    return y.length > 0 && em(0.5) > REPOUSO.y && em(0.9) - em(0.1) < REPOUSO.variacao;
  };
  // Só ignora a mão parada se a outra faz o sinal.
  const ativa = (k: Lado, outra: Lado) => presente(k) && !(parada(k) && presente(outra) && !parada(outra));
  return {
    mao,
    ativa: { d: ativa('d', 'e'), e: ativa('e', 'd') },
    centro: { d: centro('d'), e: centro('e') },
    rosto: idx.map(i => medirRosto(qs[i].f)),
    sorriso: medirSorriso(qs),
  };
}

const dCfg = (a: MedidaMao, b: MedidaMao) => media(a.cfg.map((v, i) => Math.abs(v - b.cfg[i])));
const dOri = (a: MedidaMao, b: MedidaMao) => (2 - dot(a.ap, b.ap) - dot(a.no, b.no)) / 2;
const dLoc = (a: MedidaMao, b: MedidaMao) => Math.hypot(a.loc[0] - b.loc[0], a.loc[1] - b.loc[1]);

/** Dynamic Time Warping: alinha duas execuções com ritmos diferentes. */
function alinhar(A: Medidas, B: Medidas, k: Lado): [number, number][] {
  const custo = (i: number, j: number) => {
    const a = A.mao[k][i], b = B.mao[k][j];
    return a && b ? dCfg(a, b) * 1.5 + dOri(a, b) + dLoc(a, b) * 1.5 : a || b ? 1 : 0;
  };
  const D = Array.from({ length: N + 1 }, () => Array<number>(N + 1).fill(Infinity)), janela = 10;
  D[0][0] = 0;
  for (let i = 1; i <= N; i++)
    for (let j = Math.max(1, i - janela); j <= Math.min(N, i + janela); j++)
      D[i][j] = custo(i - 1, j - 1) + Math.min(D[i - 1][j - 1], D[i - 1][j], D[i][j - 1]);
  const par: [number, number][] = [];
  let i = N, j = N;
  while (i && j) {
    par.push([i - 1, j - 1]);
    const m = Math.min(D[i - 1][j - 1], D[i - 1][j], D[i][j - 1]);
    if (m === D[i - 1][j - 1]) { i--; j--; } else if (m === D[i - 1][j]) i--; else j--;
  }
  return par;
}

const nota = (d: number, tol: number) => Math.round(100 * Math.exp(-((d / tol) ** 2) * 0.7));

/** Compara uma mão só, com alinhamento próprio. `peso` é em quantos quadros ela foi vista nos dois lados. */
function compararMao(M: Medidas, T: Medidas, k: Lado): { notas: Notas; par: [number, number][]; peso: number } | null {
  const par = alinhar(M, T, k), cm = M.centro[k], ct = T.centro[k], soma = { cfg: 0, ori: 0, mov: 0 };
  let n = 0;
  for (const [i, j] of par) {
    const a = M.mao[k][i], b = T.mao[k][j];
    if (!a || !b) continue;
    n++;
    soma.cfg += dCfg(a, b);
    soma.ori += dOri(a, b);
    soma.mov += Math.hypot(a.loc[0] - cm[0] - (b.loc[0] - ct[0]), a.loc[1] - cm[1] - (b.loc[1] - ct[1]));
  }
  if (!n) return null;
  const notas = {
    cfg: nota(soma.cfg / n, TOLERANCIA.cfg), ori: nota(soma.ori / n, TOLERANCIA.ori),
    loc: nota(Math.hypot(cm[0] - ct[0], cm[1] - ct[1]), TOLERANCIA.loc), mov: nota(soma.mov / n, TOLERANCIA.mov),
  };
  const vistas = (X: Medidas) => X.mao[k].filter(m => m !== null).length;
  return { notas, par, peso: Math.min(vistas(M), vistas(T)) };
}

/** Metade média, metade pior parâmetro: um parâmetro errado já muda o sinal. */
const totalMao = (n: Notas) => { const v = Object.values(n); return 0.5 * media(v) + 0.5 * Math.min(...v); };

/**
 * Cada mão é avaliada sozinha e pesa pelo quanto foi vista. Se a câmera só viu uma das mãos
 * de um sinal de duas, no modelo ou na tentativa, essa mão basta.
 */
function compararMedidas(M: Medidas, T: Medidas): Resultado | null {
  const usa = (X: Medidas) => LADOS.filter(k => X.ativa[k]);
  const doModelo = usa(M), daTentativa = usa(T);
  if (!doModelo.length) return null;
  const maos = LADOS.every(k => M.ativa[k] === T.ativa[k]);
  const juntas = doModelo.filter(k => T.ativa[k]);
  if (!juntas.length) return { maos, cfg: 0, ori: 0, loc: 0, mov: 0, exp: null, total: 0 };

  const rs = juntas.map(k => compararMao(M, T, k)).filter(r => r !== null);
  if (!rs.length) return null;
  const pesos = rs.reduce((s, r) => s + r.peso, 0);
  const juntar = (f: (n: Notas) => number) => rs.reduce((s, r) => s + f(r.notas) * r.peso, 0) / pesos;

  const { par } = rs.reduce((a, b) => b.peso > a.peso ? b : a);
  const difRosto = par.flatMap(([i, j]) => { const a = M.rosto[i], b = T.rosto[j]; return a && b ? [media(a.map((v, q) => Math.abs(v - b[q])))] : []; });
  // Fica a pior das duas: na média do rosto inteiro, a mudança da boca some.
  const exp = difRosto.length > par.length / 2 && M.sorriso !== null && T.sorriso !== null
    ? Math.min(nota(media(difRosto), TOLERANCIA.exp), nota(Math.abs(M.sorriso - T.sorriso), TOLERANCIA.boca)) : null;

  const total = juntar(totalMao) * (daTentativa.length > doModelo.length ? MAO_A_MAIS : 1);
  return {
    maos, cfg: Math.round(juntar(n => n.cfg)), ori: Math.round(juntar(n => n.ori)),
    loc: Math.round(juntar(n => n.loc)), mov: Math.round(juntar(n => n.mov)), exp, total: Math.round(total),
  };
}

/** Compara uma tentativa com um modelo, aceitando destro e canhoto. */
export function comparar(modelo: Quadro[], tentativa: Quadro[]): Resultado | null {
  const M = medir(modelo);
  const a = compararMedidas(M, medir(tentativa)), b = compararMedidas(M, medir(espelhar(tentativa)));
  return !a ? b : !b ? a : a.total >= b.total ? a : b;
}

export interface Avaliacao { resultado: Resultado | null; melhor: { sinal: string; total: number } | null }

/** Melhor resultado de cada sinal, do mais parecido para o menos parecido. */
function classificar(banco: Pick<Amostra, 'sinal' | 'quadros'>[], tentativa: Quadro[]): [string, Resultado][] {
  const por = new Map<string, Resultado>();
  for (const s of banco) {
    const r = comparar(s.quadros, tentativa);
    if (r && r.total > (por.get(s.sinal)?.total ?? -1)) por.set(s.sinal, r);
  }
  return [...por].sort((a, b) => b[1].total - a[1].total);
}

/** Sinais mais parecidos com a tentativa, sem saber qual a pessoa quis fazer. Sempre aponta um, mesmo que o sinal não esteja no banco. */
export const adivinhar = (banco: Pick<Amostra, 'sinal' | 'quadros'>[], tentativa: Quadro[], quantos = 2): string[] =>
  classificar(banco, tentativa).slice(0, quantos).map(([sinal]) => sinal);

/** Compara com todas as gravações. `melhor` é o sinal mais parecido, mesmo que não seja o alvo. */
export function avaliar(banco: Pick<Amostra, 'sinal' | 'quadros'>[], tentativa: Quadro[], alvo: string): Avaliacao {
  const ordem = classificar(banco, tentativa), topo = ordem[0];
  return { resultado: ordem.find(([sinal]) => sinal === alvo)?.[1] ?? null, melhor: topo ? { sinal: topo[0], total: topo[1].total } : null };
}

/**
 * Quantos pontos outro sinal pode ficar na frente sem virar erro. Com 425 sinais no aparelho quase sempre há um parecido:
 * exigir o primeiro lugar recusava 6 de 7 cópias de modelos do Signbank. Com 10, recusa 1 de 7, e aceita 0,5% dos sinais trocados.
 */
const FOLGA = 10;
export const acertou = ({ resultado: r, melhor }: Avaliacao, minimo: number): boolean =>
  !!r && !!melhor && r.total >= minimo && melhor.total - r.total <= FOLGA;

/** Nomes em que o número não é variação: faz parte do nome. */
const COM_NUMERO = ['ensino-fundamental-2'];
/** O Signbank numera os sinais diferentes da mesma palavra, como "quem-2" e "quem-3". Aqui eles são formas da mesma palavra. */
export const palavraDe = (sinal: string): string => COM_NUMERO.includes(sinal) ? sinal : sinal.replace(/-[2-9]$/, '');
/** Todos os nomes que podem estar no banco para uma palavra. */
export const nomesDe = (palavra: string): string[] =>
  [palavra, ...Array.from({ length: 8 }, (_, k) => `${palavra}-${k + 2}`)].filter(n => palavraDe(n) === palavra);

/** Nota mínima para duas gravações serem o mesmo jeito de fazer. Contra a primeira de cada forma, as do mesmo jeito de gato, lobo e cobra deram 81 ou mais, e as de outro, até 66. */
const MESMA_FORMA = 70;
/** Um exemplo de cada forma do mesmo sinal, da mais gravada para a menos. Gravação em que a mão sumiu só entra se não houver outra. */
export function formas(gravacoes: Quadro[][]): Quadro[][] {
  const boas = gravacoes.filter(q => !perdeuMaos(q)), grupos: { modelo: Quadro[]; n: number }[] = [];
  for (const q of boas.length ? boas : gravacoes) {
    const g = grupos.find(x => (comparar(x.modelo, q)?.total ?? 0) >= MESMA_FORMA);
    if (g) g.n++; else grupos.push({ modelo: q, n: 1 });
  }
  return grupos.sort((a, b) => b.n - a.n).map(g => g.modelo);
}

/** Nome do sinal a partir do arquivo: "Bom_dia (2).mp4" vira "bom dia". Devolve '' para nomes que a câmera inventa, como IMG_1234. */
export function sinalDoArquivo(arquivo: string): string {
  const n = arquivo.normalize('NFC').replace(/\.[^.]+$/, '').replace(/_/g, ' ').toLowerCase().replace(/[\s-]*\(?\d+\)?\s*$/, '').trim();
  return /\d{3}/.test(n) || /^(img|vid|video|vídeo|mov|dsc|pxl|mvi|whatsapp.*|screen.*|gravação.*)?$/.test(n) ? '' : n;
}

/** Valida uma amostra vinda de arquivo importado. */
export function amostraValida(a: unknown): a is Amostra {
  const pts = (l: unknown, n: number, nulo = true) => (nulo && l === null) ||
    (Array.isArray(l) && l.length === n && l.every(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)));
  const o = a as Partial<Amostra> | null;
  return !!o && typeof o.id === 'string' && typeof o.sinal === 'string' &&
    (o.pessoa === undefined || typeof o.pessoa === 'string') && (o.fonte === undefined || FONTES.includes(o.fonte)) && Array.isArray(o.quadros) && o.quadros.length >= 6 &&
    o.quadros.every(q => !!q && Number.isFinite(q.t) && pts(q.p, POSE.length, false) && pts(q.d, 21) && pts(q.e, 21) && pts(q.f, ROSTO.length));
}
