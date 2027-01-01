/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Ponto, Quadro } from '../src/core';
import { adivinharTreinado, montar, notas, preparar } from '../src/treinado';

const ler = (f: string) => readFileSync(new URL(`../public/modelo/${f}`, import.meta.url));
const receita = JSON.parse(ler('minds.json').toString());
const bytes = new Uint8Array(ler('minds.bin')).buffer;
const modelo = montar(receita, bytes);

/** Movimento inventado, sem gravação de ninguém. */
const sintetico: Quadro[] = Array.from({ length: 40 }, (_, k) => {
  const s = Math.round(300 * Math.sin(k / 6)), m = (x: number): Ponto[] => Array.from({ length: 21 }, (_, i) => [x + s + (i % 5) * 40, 200 - s - (i >> 2) * 50, 0]);
  return { t: k * 70, p: [[0, -700, 0], [500, 0, 0], [-500, 0, 0], [600, 700, 0], [-600, 700, 0], [400, 200, 0], [-400, 200, 0]], d: m(-400), e: k % 4 ? m(300) : null, f: null };
});

describe('modelo treinado', () => {
  it('tem 20 sinais diferentes e números válidos', () => {
    expect(new Set(modelo.sinais).size).toBe(20);
    expect(preparar(sintetico)).toHaveLength(48 * 192);
    expect(notas(modelo, sintetico).every(v => Math.abs(v) <= 1.001)).toBe(true);
    expect(adivinharTreinado(modelo, sintetico)).toHaveLength(2);
  });
  it('dá as mesmas notas que o treino em Python', () => {
    const python = [0.1256, 0.0143, -0.0312, 0.2223, -0.0318, 0.0137, 0.0038, 0.1036, 0.0071, 0.0629, 0.1274, 0.2069, -0.0326, 0.015, -0.0677, -0.0141, -0.0717, 0.0426, -0.0132, -0.0044];
    notas(modelo, sintetico).forEach((v, i) => expect(v).toBeCloseTo(python[i], 2));
  });
  it('recusa pesos incompletos', () => expect(() => montar(receita, bytes.slice(2))).toThrow());
});
