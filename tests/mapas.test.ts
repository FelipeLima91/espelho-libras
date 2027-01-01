import { describe, expect, it } from 'vitest';
import { amostraValida, type Ponto } from '../src/core';
import { abrirJson, estrutura, lerMapas, type Ajustes } from '../src/mapas';

/** Pontos inventados, sem gravação de ninguém, em uma imagem de 1600 x 900. */
const N = 20, AJ: Ajustes = { formato: 16 / 9, ritmo: 25 };
const mao = (x: number, y: number): Ponto[] => Array.from({ length: 21 }, (_, i) => i ? [x + ((i - 1) >> 2) * 0.01, y - 0.03 - ((i - 1) % 4) * 0.02, -0.01] : [x, y, 0.001]);
const corpo = (k: number): Ponto[] => Array.from({ length: 33 }, (_, i): Ponto => ({ 0: [0.5, 0.2, 0], 11: [0.6, 0.4, 0], 12: [0.4, 0.4, 0], 13: [0.63, 0.6, 0], 14: [0.37, 0.6, 0], 15: [0.6, 0.85, 0], 16: [0.4 + k * 0.005, 0.5, 0] } as Record<number, Ponto>)[i] ?? [0.5, 0.5, 0]);
const obj = (l: Ponto[]) => l.map(([x, y, z]) => ({ x, y, z, visibility: 1 }));
const quadros = Array.from({ length: N }, (_, k) => ({ pose: corpo(k), d: mao(0.4 + k * 0.005, 0.5) }));
const zeros = (n: number) => Array<number>(n).fill(0);
const js = quadros.map(q => ({ poseLandmarks: obj(q.pose), rightHandLandmarks: obj(q.d) }));
const ler = (j: unknown, aj = AJ) => lerMapas(JSON.parse(JSON.stringify(j)), 'casa_01.json', aj);
const certo = ler(js).mapas[0].quadros;

describe('mapas de outros programas', () => {
  it('lê quadros do MediaPipe e usa o nome do arquivo', () => {
    const r = ler(js);
    expect(r.mapas).toHaveLength(1);
    expect(r.mapas[0].sinal).toBe('casa');
    expect(r).toMatchObject({ faltaFormato: true, faltaRitmo: true, semProfundidade: false, maosTrocadas: 0 });
    expect(certo).toHaveLength(N);
    expect(certo[1].t).toBe(40);
    expect(certo[0].p[1][0] - certo[0].p[2][0]).toBe(1000);
    expect(amostraValida({ id: 'x', sinal: 'casa', quadros: certo })).toBe(true);
  });
  it('dá o mesmo resultado em todos os jeitos de organizar', () => {
    const fila258 = quadros.map(q => [...q.pose.flatMap(p => [...p, 1]), ...zeros(63), ...q.d.flat()]);
    const fila1662 = quadros.map(q => [...q.pose.flatMap(p => [...p, 1]), ...zeros(1404), ...zeros(63), ...q.d.flat()]);
    const fila225 = quadros.map(q => [...q.pose.flat(), ...zeros(63), ...q.d.flat()]);
    const p543 = quadros.map(q => [...Array(468).fill([null, null, null]), ...Array(21).fill([null, null, null]), ...q.pose, ...q.d]);
    for (const j of [
      fila258, fila1662, fila225, p543,
      { frames: quadros.map((q, i) => ({ frame: i, landmarks: { pose: q.pose, right_hand: q.d, left_hand: [] } })) },
      { pose: quadros.map(q => q.pose), left_hand: quadros.map(() => null), right_hand: quadros.map(q => q.d) },
      Object.fromEntries(quadros.map((q, i) => [`frame_${i}`, { pose: q.pose.flat(), right_hand: q.d.flat() }])),
      quadros.map(q => ({ poseLandmarks: [obj(q.pose)], rightHandLandmarks: [obj(q.d)], leftHandLandmarks: [] })),
    ]) expect(ler(j).mapas[0]?.quadros).toEqual(certo);
  });
  it('lê pixels sem perguntar o formato, e o tempo em segundos', () => {
    const r = ler({ label: 'Café', fps: 10, frames: quadros.map((q, i) => ({ timestamp: i / 25, pose: q.pose.map(([x, y, z]) => [x * 1600, y * 900, z * 1600]), right_hand: q.d.map(([x, y, z]) => [x * 1600, y * 900, z * 1600]) })) });
    expect(r).toMatchObject({ faltaFormato: false, faltaRitmo: false });
    expect(r.mapas[0].sinal).toBe('café');
    expect(r.mapas[0].quadros.map(q => q.t)).toEqual(certo.map(q => q.t));
    // A conta em pixels pode arredondar 1 milésimo para o outro lado.
    const soltos = (qs: typeof certo) => qs.flatMap(q => [...q.p, ...q.d!].flat());
    const c = soltos(certo);
    expect(Math.max(...soltos(r.mapas[0].quadros).map((v, i) => Math.abs(v - c[i])))).toBeLessThanOrEqual(1);
  });
  it('separa vários sinais e várias pessoas', () => {
    const r = ler({ metadata: { width: 1600, height: 900, fps: 25 }, samples: [{ gloss: 'sim', signer_id: 3, frames: js }, { gloss: 'não', signer_id: 4, frames: js }] });
    expect(r.mapas.map(m => [m.sinal, m.pessoa])).toEqual([['sim', '3'], ['não', '4']]);
    expect(r).toMatchObject({ faltaFormato: false, faltaRitmo: false });
    expect(ler({ pessoa1: { bom_dia: [js, js] }, pessoa2: { oi: js } }).mapas.map(m => [m.sinal, m.pessoa])).toEqual([['bom dia', 'pessoa1'], ['bom dia', 'pessoa1'], ['oi', 'pessoa2']]);
  });
  it('conserta mãos com o lado trocado', () => {
    const r = ler(quadros.map(q => ({ pose: q.pose, left_hand: q.d })));
    expect(r.maosTrocadas).toBe(1);
    expect(r.mapas[0].quadros).toEqual(certo);
  });
  it('diz por que não serve', () => {
    expect(ler(quadros.map(q => ({ right_hand: q.d })))).toMatchObject({ mapas: [], semOmbros: 1 });
    expect(ler(quadros.map(q => ({ pose: q.pose })))).toMatchObject({ mapas: [], semMaos: 1 });
    expect(ler(js, { formato: 1, ritmo: 1 })).toMatchObject({ mapas: [] });
    expect(ler(quadros.map(q => ({ pose: q.pose.map(p => p.slice(0, 2)), right_hand: q.d.map(p => p.slice(0, 2)) }))).semProfundidade).toBe(true);
  });
  it('preserva o rosto ao ler JSON no formato do próprio app', () => {
    const rosto: Ponto[] = Array.from({ length: 56 }, (_, i) => [i - 28, -500 + (i % 7) * 20, 0]);
    const entrada = { amostras: [{ sinal: 'casa', quadros: certo.map(q => ({ ...q, f: rosto })) }] };
    const r = lerMapas(entrada, 'casa.json', AJ);
    expect(r.mapas).toHaveLength(1);
    expect(r.mapas[0].quadros[0].f).toHaveLength(56);
    expect(r.mapas[0].quadros[0].f).toEqual(rosto);
  });
  it('descreve o que não conhece sem mostrar valores', () => {
    expect(ler({ autor: 'Fulano', xyz: [[1, 2]] }).mapas).toEqual([]);
    expect(estrutura({ autor: 'Fulano', xyz: [[1, 2]] })).toBe('{ autor: texto, xyz: [1 x [2 números]] }');
    expect(ler(null).mapas).toEqual([]);
    expect(abrirJson('{"a":1}\n{"a":2}\n')).toEqual([{ a: 1 }, { a: 2 }]);
    expect(() => abrirJson('oi')).toThrow();
  });
});
