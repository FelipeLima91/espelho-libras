/**
 * Junta os pontos extraídos (dados/pontos) e as exportações do app (dados/exportados) em dados/amostras.json,
 * com a mesma normalização do app. Uso: node treino/preparar.ts
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { amostraValida, normalizar, perdeuMaos, type Quadro } from '../src/core.ts';

const DADOS = new URL('./dados/', import.meta.url);
const ler = (pasta: string) => {
  const u = new URL(`${pasta}/`, DADOS);
  return existsSync(u) ? readdirSync(u).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(f, u), 'utf8'))) : [];
};
interface Linha { id: string; sinal: string; pessoa: string | null; fonte: string; quadros: Quadro[] }
const linhas = new Map<string, Linha>();
let ruins = 0;
for (const v of ler('pontos')) {
  const quadros = normalizar(v.brutos);
  if (!quadros || perdeuMaos(quadros)) { ruins++; continue; }
  linhas.set(v.id, { id: v.id, sinal: v.sinal, pessoa: v.pessoa, fonte: v.fonte, quadros });
}
for (const j of ler('exportados')) for (const a of j.amostras) {
  if (!amostraValida(a)) { ruins++; continue; }
  linhas.set(a.id, { id: a.id, sinal: a.sinal, pessoa: a.pessoa ?? null, fonte: a.fonte ?? 'nossa', quadros: a.quadros });
}
const r = [...linhas.values()];
writeFileSync(new URL('amostras.json', DADOS), JSON.stringify(r));
console.log(`amostras: ${r.length} | descartadas: ${ruins} | sinais: ${new Set(r.map(x => x.sinal)).size} | pessoas: ${new Set(r.map(x => x.pessoa)).size} | sem pessoa: ${r.filter(x => !x.pessoa).length}`);
