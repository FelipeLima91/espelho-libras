import { expect, it } from 'vitest';
import { contarMaos, resumir } from '../src/contagem';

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
