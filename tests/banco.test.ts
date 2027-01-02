import { expect, it } from 'vitest';
import * as banco from '../src/banco';
import type { Ponto } from '../src/core';

/** Pontos inventados. Sem IndexedDB, o banco fica só na memória. */
const q = (v: number, mais = {}) => Array.from({ length: 12 }, (_, k) => ({
  t: k * 40, p: [[0, -700, 0], [500, 0, 0], [-500, 0, 0], [600, 700, 0], [-600, 700, 0], [400, 900, 0], [-400, -200, 0]] as Ponto[],
  d: Array.from({ length: 21 }, (_, i): Ponto => [-400 + k * v + i, -200 - i * 9, 1]), e: null, f: null, ...mais,
}));
const arq = (...amostras: unknown[]) => JSON.stringify({ formato: 'espelho-sinais', versao: 1, amostras });
const base = { id: 'b83cd8e1-f4a0-465c-8859-a6a06268905a', origem: 'video', data: '2027-01-01' };

it('importa sinais diferentes mesmo com o id repetido', async () => {
  expect((await banco.importar(arq({ ...base, sinal: 'a', quadros: q(1) }))).novas).toEqual(['a']);
  const r = await banco.importar(arq({ ...base, sinal: 'B ', quadros: q(2) }, { ...base, sinal: 'c', quadros: q(3) }));
  expect(r).toEqual({ novas: ['b', 'c'], repetidas: [], completadas: [], recusadas: [] });
  expect(new Set(banco.listar().map(a => a.id)).size).toBe(3);
});
it('só chama de repetida a que tem os mesmos pontos', async () => {
  const r = await banco.importar(arq({ ...base, id: 'outro', sinal: 'z', quadros: q(1) }));
  expect(r).toEqual({ novas: [], repetidas: [{ sinal: 'z', como: 'a' }], completadas: [], recusadas: [] });
});
it('completa o rosto de uma gravação que entrou sem ele', async () => {
  const f = Array.from({ length: 56 }, (_, i): Ponto => [i, -500, 0]), antes = banco.listar().length;
  const arquivo = arq({ ...base, sinal: 'a', quadros: q(1, { f }) });
  // O arquivo pode diferir do que está guardado por arredondamento.
  const quase = arq({ ...base, sinal: 'a', quadros: q(1, { f }).map(x => ({ ...x, d: x.d.map(([a, b, c]) => [a + 2, b - 1, c]) })) });
  expect((await banco.importar(quase)).completadas).toEqual(['a']);
  expect(banco.listar()).toHaveLength(antes);
  expect(banco.listar().find(a => a.sinal === 'a')!.quadros[0].f).toEqual(f);
  expect((await banco.importar(arquivo)).repetidas).toEqual([{ sinal: 'a', como: 'a' }]);
  expect((await banco.importar(arq({ ...base, sinal: 'a', quadros: q(1) }))).completadas).toEqual([]);
  expect(banco.listar().find(a => a.sinal === 'a')!.quadros[0].f).toEqual(f);
});
it('conserta campos errados e diz o que não deu para ler', async () => {
  const r = await banco.importar(arq({ sinal: 'd', id: 7, origem: 'web', data: 'ontem', pessoa: 'Ana', quadros: q(4, { f: [[1, 2, 3]] }) }, { quadros: q(5) }, { ...base, sinal: 'sem corpo', quadros: q(6, { p: null }) }, null), 'uva.json');
  expect(r.novas).toEqual(['d', 'uva']);
  expect(r.recusadas).toEqual(['sem corpo', 'uva']);
  const d = banco.listar().find(a => a.sinal === 'd')!;
  expect(d).toMatchObject({ origem: 'video', pessoa: expect.stringMatching(/^p[0-9a-f]{8}$/) });
  expect(d.id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  expect(d.data).toMatch(/^\d{4}-\d\d-\d\d$/);
  await expect(banco.importar('{"a":1}')).rejects.toThrow();
});

it('junta os sinais numerados do Signbank na mesma palavra', async () => {
  await banco.importar(arq({ ...base, sinal: 'quem', quadros: q(31) }, { ...base, sinal: 'quem-2', quadros: q(32) }, { ...base, sinal: 'quem-3', quadros: q(33) }));
  expect(banco.listar().filter(a => a.sinal === 'quem').length).toBe(3);
  await banco.apagarSinal('quem');
  expect(banco.listar().some(a => a.sinal.startsWith('quem'))).toBe(false);
});
