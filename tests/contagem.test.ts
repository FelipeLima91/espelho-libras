import { expect, it } from 'vitest';
import { concluir, contarMaos, resumir } from '../src/contagem';

const mao = (x: number) => Array.from({ length: 21 }, (_, i) => ({ x: x + (i % 5) * 0.02, y: 0.5 - (i >> 2) * 0.03 }));

it('conta mãos diferentes e não conta a mesma duas vezes', () => {
  expect(contarMaos([])).toBe(0);
  expect(contarMaos([mao(0.3)])).toBe(1);
  expect(contarMaos([mao(0.3), mao(0.6)])).toBe(2);
  expect(contarMaos([mao(0.3), mao(0.305)])).toBe(1);
});

it('resume em que parte do teste as mãos apareceram', () => {
  const q = [2, 2, 1, 0].map(maos => ({ maos, ms: 10 }));
  expect(resumir(q, 2)).toEqual({ quadros: 4, todas: 50, algumas: 25, ms: 10 });
  expect(resumir(q, 1)).toEqual({ quadros: 4, todas: 75, algumas: 0, ms: 10 });
  expect(resumir([], 2)).toEqual({ quadros: 0, todas: 0, algumas: 0, ms: 0 });
});

it('conclui pela mudança mais simples que resolve', () => {
  const c = (a: number, b: number, d: number, e: number) => concluir({ normal: { hoje: a, novo: b }, alto: { hoje: d, novo: e } }).melhor;
  expect(c(85, 90, 88, 91)).toEqual(['normal', 'hoje']);
  expect(c(20, 30, 85, 90)).toEqual(['alto', 'hoje']);
  expect(c(20, 90, 30, 92)).toEqual(['normal', 'novo']);
  expect(c(20, 30, 40, 92)).toEqual(['alto', 'novo']);
  expect(concluir({ normal: { hoje: 10, novo: 0 }, alto: { hoje: 45, novo: 20 } }).titulo).toMatch(/Nenhuma/);
});
