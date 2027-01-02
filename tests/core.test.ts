import { describe, expect, it } from 'vitest';
import { acertou, adivinhar, amostraValida, avaliar, comparar, espelhar, formas, lerQuadro, normalizar, nomesDe, novoCodigo, ehCodigo, palavraDe, perdeuMaos, semNome, sinalDoArquivo, type Amostra, type Quadro, type Resultado } from '../src/core';

/** Gerador de sinais sintéticos, com ruído repetível. */
const PROP = 4 / 3;
let semente = 1;
const ruido = () => (semente = semente * 16807 % 2147483647) / 2147483647 - 0.5;
type P = { x: number; y: number; z: number };

/** dedos: 0 aberto, 1 fechado (polegar ao mínimo). */
function mao(cx: number, cy: number, dedos: number[], giro: number, lado: number, tam: number): P[] {
  const pts = [[0, 0, 0]], base = [[-0.35, -0.25], [-0.3, -0.95], [0, -1], [0.25, -0.92], [0.45, -0.8]];
  for (let f = 0; f < 5; f++) for (let k = 0; k < 4; k++) {
    const l = (f ? 0.27 : 0.3) * k, c = dedos[f];
    pts.push([base[f][0] + (f ? 0 : -0.5 * l * (1 - c)), base[f][1] - l * (1 - 1.7 * c) * (f ? 1 : 0.6), -Math.sin(c * Math.PI) * l * 0.8]);
  }
  const C = Math.cos(giro), S = Math.sin(giro), r = () => ruido() * 0.002;
  return pts.map(([px, y, z]) => { const x = px * lado; return { x: (cx + (x * C - y * S) * tam + r()) / PROP, y: cy + (x * S + y * C) * tam + r(), z: (z * tam + r()) / PROP }; });
}

interface Opcoes { dedos?: number[]; giro?: number; dy?: number; caminho?: 'h' | 'v'; duas?: boolean; outraEm?: [y: number, balanco: number]; n?: number; escala?: number; desloca?: number; some?: [number, number]; boca?: [largura: number, cantos: number] }
function sinal({ dedos = [0, 0, 0, 0, 0], giro = 0, dy = 0, caminho = 'h', duas = false, outraEm, n = 60, escala = 1, desloca = 0, some, boca }: Opcoes = {}): Quadro[] | null {
  const pt = (x: number, y: number): [number, number] => [0.667 + (x - 0.667) * escala + desloca, 0.5 + (y - 0.5) * escala];
  const corpo: Record<number, [number, number]> = { 11: [0.8, 0.55], 12: [0.53, 0.55], 13: [0.85, 0.75], 14: [0.48, 0.75], 15: [0.8, 0.8], 16: [0.5, 0.6] };
  // Olhos a 0,08 um do outro; a boca é dada em relação a essa distância.
  const rosto: Record<number, [number, number]> = boca ? {
    33: [0.627, 0.28], 263: [0.707, 0.28], 13: [0.667, 0.34], 14: [0.667, 0.34],
    61: [0.667 - 0.04 * boca[0], 0.34 - 0.08 * boca[1]], 291: [0.667 + 0.04 * boca[0], 0.34 - 0.08 * boca[1]],
  } : {};
  return normalizar(Array.from({ length: n }, (_, i) => {
    const a = i / (n - 1) * 2 * Math.PI, mx = caminho === 'h' ? 0.1 * Math.sin(a) : 0, my = caminho === 'v' ? 0.12 * Math.sin(a) : 0;
    const visivel = !some || i < some[0] || i >= some[1];
    return lerQuadro({
      poseLandmarks: Array.from({ length: 33 }, (_, k) => { const [x, y] = pt(...(corpo[k] ?? [0.667, 0.3])); return { x: x / PROP, y, z: 0 }; }),
      rightHandLandmarks: visivel ? mao(...pt(0.5 + mx, 0.6 + dy + my), dedos, giro, 1, 0.09 * escala) : undefined,
      leftHandLandmarks: outraEm ? mao(...pt(0.75, outraEm[0] + outraEm[1] * Math.sin(a)), [0, 0, 0, 0, 0], 0, -1, 0.09 * escala) : duas ? mao(...pt(0.84 - mx, 0.6 + dy + my), dedos, -giro, -1, 0.09 * escala) : undefined,
      faceLandmarks: Array.from({ length: 468 }, (_, k) => { const [x, y] = rosto[k] ?? [0.667 + Math.sin(k * 7) * 0.06, 0.3 + Math.cos(k * 3) * 0.08]; return { x: x / PROP, y, z: 0 }; }),
    }, i * 33, PROP);
  }));
}

const modelo = sinal()!;
const contra = (o: Opcoes) => comparar(modelo, sinal(o)!)!;
const pior = (r: Resultado) => (['cfg', 'ori', 'loc', 'mov'] as const).toSorted((a, b) => r[a] - r[b])[0];

describe('comparar', () => {
  it('aceita o mesmo sinal, mesmo mais lento, menor e fora do centro', () => {
    expect(contra({}).total).toBeGreaterThan(85);
    expect(contra({ n: 100, escala: 0.7, desloca: 0.1 }).total).toBeGreaterThan(80);
  });
  it.each<[string, Opcoes, string]>([
    ['forma da mão', { dedos: [1, 1, 1, 1, 1] }, 'cfg'],
    ['orientação', { giro: Math.PI / 2 }, 'ori'],
    ['local', { dy: -0.25 }, 'loc'],
    ['movimento', { caminho: 'v' }, 'mov'],
  ])('reprova e aponta erro de %s', (_, o, esperado) => {
    const r = contra(o);
    expect(pior(r)).toBe(esperado);
    expect(r.total).toBeLessThan(65);
  });
  it('reconhece sinal de duas mãos vendo só uma, na tentativa ou no modelo', () => {
    const duas = sinal({ duas: true })!;
    for (const k of ['d', 'e'] as const) {
      const uma = duas.map(q => ({ ...q, [k]: null }));
      for (const r of [comparar(duas, uma)!, comparar(uma, duas)!]) {
        expect(r.maos).toBe(false);
        expect(r.total).toBeGreaterThan(85);
      }
    }
  });
  it('ainda reprova erro na única mão vista', () => {
    const errada = sinal({ duas: true, dedos: [1, 1, 1, 1, 1] })!.map(q => ({ ...q, e: null }));
    expect(comparar(sinal({ duas: true })!, errada)!.total).toBeLessThan(65);
  });
  it('desconta pouco quando a tentativa usa uma mão a mais', () => {
    const r = contra({ duas: true });
    expect(r.maos).toBe(false);
    expect(r.total).toBeLessThan(contra({}).total);
  });
  it('ignora a outra mão parada embaixo, no modelo ou na tentativa', () => {
    const comMaoParada = sinal({ outraEm: [0.8, 0] })!;
    for (const r of [comparar(modelo, comMaoParada)!, comparar(comMaoParada, modelo)!, comparar(comMaoParada, espelhar(modelo))!]) {
      expect(r.maos).toBe(true);
      expect(r.total).toBeGreaterThan(85);
    }
  });
  it.each<[string, [number, number]]>([['baixa que se move', [0.8, 0.05]], ['parada na altura do peito', [0.7, 0]]])(
    'conta a outra mão %s', (_, outraEm) => expect(contra({ outraEm }).maos).toBe(false));
  it('não conta a espera com a mão embaixo antes e depois do sinal', () => {
    const baixa = (q: Quadro, t: number): Quadro => ({ ...q, t, d: q.d!.map(([x, y, z]) => [x, y + 900, z]) });
    const fim = modelo.at(-1)!, n = 25, passo = 33;
    const comEspera = [
      ...Array.from({ length: n }, (_, i) => baixa(modelo[0], i * passo)),
      ...modelo.map(q => ({ ...q, t: q.t + n * passo })),
      ...Array.from({ length: n }, (_, i) => baixa(fim, fim.t + (n + i + 1) * passo)),
    ];
    expect(comparar(modelo, comEspera)!.total).toBeGreaterThan(95);
    expect(comparar(comEspera, modelo)!.total).toBeGreaterThan(95);
  });
  it('aceita canhoto', () => expect(comparar(modelo, espelhar(sinal()!))!.total).toBeGreaterThan(85));
});

describe('formas do mesmo sinal', () => {
  const outra = { dedos: [1, 1, 1, 1, 1], giro: Math.PI / 2 };
  it('separa jeitos diferentes e põe o mais gravado primeiro', () => {
    const a = sinal()!, b = sinal(outra)!, b2 = sinal({ ...outra, n: 80 })!;
    expect(formas([a, b, b2])).toEqual([b, a]);
    expect(formas([a, sinal({ n: 80 })!])).toEqual([a]);
    expect(formas([])).toEqual([]);
  });
  it('não mostra gravação sem mão como outra forma', () => {
    const a = sinal()!, ruim = a.map((q, i) => i % 4 ? { ...q, d: null, e: null } : q);
    expect(formas([ruim, a])).toEqual([a]);
    expect(formas([ruim])).toEqual([ruim]);
  });
});

describe('nomes com número do Signbank', () => {
  it.each([['quem-3', 'quem'], ['saber-não-4', 'saber-não'], ['quem', 'quem'], ['ben 10', 'ben 10'], ['covid-19', 'covid-19'], ['ensino-fundamental-2', 'ensino-fundamental-2']])('%s vira %s', (nome, palavra) => {
    expect(palavraDe(nome)).toBe(palavra);
    expect(nomesDe(palavra)).toContain(nome);
  });
  it('não leva junto um nome em que o número não é variação', () => {
    expect(nomesDe('ensino-fundamental')).not.toContain('ensino-fundamental-2');
  });
});

describe('acertou', () => {
  const nota = (total: number, outro: number) => ({ resultado: { ...contra({}), total }, melhor: { sinal: 'outro', total: outro } });
  it('aceita se a nota passa, mesmo com outro sinal um pouco na frente', () => {
    expect(acertou(nota(80, 90), 65)).toBe(true);
    expect(acertou(nota(80, 91), 65)).toBe(false);
    expect(acertou(nota(64, 64), 65)).toBe(false);
    expect(acertou({ resultado: null, melhor: null }, 65)).toBe(false);
  });
});

describe('expressão', () => {
  const neutro = sinal({ boca: [0.56, 0] })!, sorriso = sinal({ boca: [0.67, 0.02] })!, sorrisoLargo = sinal({ boca: [0.75, 0.07] })!;
  it('separa rosto neutro de sorriso, sem mexer no total', () => {
    const igual = comparar(sorriso, sorriso)!, r = comparar(sorriso, neutro)!;
    expect(igual.exp).toBeGreaterThan(85);
    expect(r.exp).toBeLessThan(50);
    expect(comparar(neutro, sorriso)!.exp).toBeLessThan(50);
    expect(Math.abs(r.total - igual.total)).toBeLessThan(5);
  });
  it('não tira nota de quem sorri mais que o modelo', () => expect(comparar(sorriso, sorrisoLargo)!.exp).toBeGreaterThan(85));
});

describe('perdeuMaos', () => {
  const duas = sinal({ duas: true })!;
  it('não avisa quando pelo menos uma mão aparece bem', () => {
    expect(perdeuMaos(modelo)).toBe(false);
    expect(perdeuMaos(duas)).toBe(false);
    expect(perdeuMaos(duas.map((q, i) => i % 3 ? { ...q, e: null } : q))).toBe(false);
  });
  it('avisa quando nenhuma das mãos aparece bem', () =>
    expect(perdeuMaos(duas.map((q, i) => ({ ...q, d: i % 3 ? null : q.d, e: i % 3 === 1 ? q.e : null })))).toBe(true));
});

describe('normalizar', () => {
  it('recusa gravação sem mãos ou curta demais', () => {
    expect(sinal({ some: [0, 60] })).toBeNull();
    expect(sinal({ n: 4 })).toBeNull();
  });
  it('tolera sumiço curto da mão e corta em sumiço longo', () => {
    expect(sinal({ some: [30, 36] })).toHaveLength(60);
    expect(sinal({ some: [10, 30] })).toHaveLength(30);
  });
});

it('avaliar aponta o sinal mais parecido', () => {
  const indicador: Opcoes = { dedos: [1, 0, 1, 1, 1], caminho: 'v' };
  const r = avaliar([{ sinal: 'a', quadros: modelo }, { sinal: 'b', quadros: sinal(indicador)! }], sinal(indicador)!, 'a');
  expect(r.melhor?.sinal).toBe('b');
  expect(r.resultado!.total).toBeLessThan(65);
});

it('amostraValida recusa dados quebrados', () => {
  const a = { id: '1', sinal: 'casa', origem: 'camera', data: '2026-12-30', quadros: modelo };
  expect(amostraValida(a)).toBe(true);
  expect(amostraValida({ ...a, quadros: [{ t: 0 }] })).toBe(false);
  expect(amostraValida(null)).toBe(false);
});

it('adivinhar devolve os sinais do mais parecido para o menos parecido, sem repetir', () => {
  const b = sinal({ dedos: [1, 0, 1, 1, 1], caminho: 'v' })!;
  const banco = [{ sinal: 'a', quadros: modelo }, { sinal: 'b', quadros: b }, { sinal: 'b', quadros: b }];
  expect(adivinhar(banco, b)).toEqual(['b', 'a']);
  expect(adivinhar(banco, modelo)).toEqual(['a', 'b']);
  expect(adivinhar([], modelo)).toEqual([]);
});

describe('dados para treino', () => {
  it('tira o nome do sinal do arquivo', () => {
    expect(['Bom_dia (2).mp4', 'bom dia 3.mov', 'casa-1.mp4', 'Maçã.webm'.normalize('NFD'), 'bem-vindo.mp4'].map(sinalDoArquivo)).toEqual(['bom dia', 'bom dia', 'casa', 'maçã', 'bem-vindo']);
  });
  it('não inventa sinal com nome de câmera', () => {
    for (const n of ['IMG_1234.MOV', 'VID_20270101_101010.mp4', 'PXL_20270101.mp4', 'WhatsApp Video 2027-01-01 at 10.10.10.mp4', '001.mp4', 'video (1).mp4']) expect(sinalDoArquivo(n)).toBe('');
  });
  it('aceita gravação antiga sem pessoa e recusa valores errados', () => {
    const a = { id: '1', sinal: 'x', origem: 'camera', data: '2027-01-01', quadros: sinal()! };
    expect(amostraValida(a)).toBe(true);
    expect(amostraValida({ ...a, pessoa: 'ana', fonte: 'livre' })).toBe(true);
    expect(amostraValida({ ...a, fonte: 'outra' })).toBe(false);
  });
  it('troca nome por código, sempre o mesmo para a mesma pessoa', () => {
    const a = (pessoa?: string) => ({ id: '1', sinal: 'x', origem: 'camera', data: '2027-01-01', quadros: [], pessoa }) as Amostra, trocas = new Map<string, string>();
    const [ana, bia, ana2] = ['ana', 'bia', 'ana'].map(p => semNome(a(p), trocas).pessoa);
    expect(ehCodigo(ana) && ehCodigo(bia)).toBe(true);
    expect(ana).toBe(ana2);
    expect(ana).not.toBe(bia);
    const c = novoCodigo();
    expect(semNome(a(c), trocas).pessoa).toBe(c);
    expect(semNome(a(), trocas).pessoa).toBeUndefined();
  });
});
