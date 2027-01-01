import { expect, it } from 'vitest';
import { TEMAS } from '../src/temas';

it('cada tema tem 15 palavras, em minúsculas e sem repetir', () => {
  const todas = TEMAS.flatMap(t => t.palavras);
  for (const t of TEMAS) expect(t.palavras).toHaveLength(15);
  expect(new Set(todas).size).toBe(todas.length);
  for (const p of todas) expect(p).toBe(p.trim().toLowerCase());
});
