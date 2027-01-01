import { amostraValida, semNome, type Amostra, type Fonte } from './core';

/** Guarda as amostras no IndexedDB. Se o navegador bloquear, fica só na memória. */
const LOJA = 'a';
let db: IDBDatabase | null = null;
let itens: Amostra[] = [];

const executar = <T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) =>
  new Promise<T | undefined>((ok, falha) => {
    if (!db) return ok(undefined);
    const t = db.transaction(LOJA, modo), pedido = f(t.objectStore(LOJA));
    t.oncomplete = () => ok(pedido.result);
    t.onerror = t.onabort = () => falha(t.error);
  });

export async function abrir(): Promise<void> {
  db = await new Promise<IDBDatabase | null>(ok => {
    try {
      const r = indexedDB.open('espelho-sinais', 1);
      r.onupgradeneeded = () => r.result.createObjectStore(LOJA, { keyPath: 'id' });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch { ok(null); }
  });
  // Uma versão anterior aceitava apelido: troca por código também no que já estava guardado.
  const trocas = new Map<string, string>();
  for (const a of (await executar<Amostra[]>('readonly', s => s.getAll())) ?? []) {
    const limpa = semNome(a, trocas);
    if (limpa !== a) await executar('readwrite', s => s.put(limpa));
    itens.push(limpa);
  }
}

export const listar = (): readonly Amostra[] => itens;

export async function guardar(a: Amostra): Promise<void> {
  await executar('readwrite', s => s.put(a));
  itens.push(a);
}

export async function apagar(ids: readonly string[]): Promise<void> {
  for (const id of ids) await executar('readwrite', s => s.delete(id));
  itens = itens.filter(a => !ids.includes(a.id));
}

export async function apagarSinal(sinal: string): Promise<void> {
  for (const a of itens.filter(x => x.sinal === sinal)) await executar('readwrite', s => s.delete(a.id));
  itens = itens.filter(a => a.sinal !== sinal);
}

export const exportar = (): string => JSON.stringify({
  formato: 'espelho-sinais',
  versao: 1,
  unidade: '1000 = largura dos ombros; origem = meio dos ombros',
  amostras: itens,
});

/** Importa amostras válidas e inéditas. `fonte` vale para as que não dizem de onde vieram. Lança erro se o arquivo não for do formato esperado. */
export async function importar(texto: string, fonte?: Fonte): Promise<number> {
  const j = JSON.parse(texto) as { formato?: unknown; amostras?: unknown };
  if (j?.formato !== 'espelho-sinais' || !Array.isArray(j.amostras)) throw new Error('formato');
  const ids = new Set(itens.map(a => a.id)), trocas = new Map<string, string>();
  let n = 0;
  for (const a of j.amostras) {
    if (!amostraValida(a) || ids.has(a.id)) continue;
    await guardar(semNome(fonte && !a.fonte ? { ...a, fonte } : a, trocas));
    ids.add(a.id);
    n++;
  }
  return n;
}
