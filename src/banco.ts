import { amostraValida, FONTES, palavraDe, semNome, sinalDoArquivo, type Amostra, type Pontos, type Quadro } from './core';
import { abrirJson, lerMapas } from './mapas';

/** Guarda as amostras no IndexedDB. Se o navegador bloquear, fica só na memória. */
const LOJA = 'a';
let db: IDBDatabase | null = null;
let itens: Amostra[] = [];

/** Na memória a gravação fica com o nome da palavra. No aparelho e no banco, o nome original não muda. */
const comPalavra = (a: Amostra): Amostra => { const sinal = palavraDe(a.sinal); return sinal === a.sinal ? a : { ...a, sinal }; };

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
    itens.push(comPalavra(limpa));
  }
}

export const listar = (): readonly Amostra[] => itens;

export async function guardar(a: Amostra): Promise<void> {
  await executar('readwrite', s => s.put(a));
  itens.push(comPalavra(a));
  // Pede ao navegador para não apagar as gravações quando faltar espaço. Nem todo navegador atende.
  if (db && !pediu) { pediu = true; void navigator.storage?.persist?.().catch(() => false); }
}
let pediu = false;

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

export interface Importacao {
  /** Nome de cada gravação guardada. */
  novas: string[];
  /** Gravações com os mesmos pontos de uma que já está aqui. `como` é o nome dessa. */
  repetidas: { sinal: string; como: string }[];
  /** Já estavam aqui sem o rosto, e este arquivo trouxe o rosto. */
  completadas: string[];
  /** Gravações que não deu para aproveitar. */
  recusadas: string[];
}

/** Diferença de arredondamento aceita entre duas cópias da mesma gravação: passar de novo pela normalização muda até 5 (1000 = largura dos ombros). */
const ARREDONDA = 6;
function mesmosPontos(a: Quadro[], b: Quadro[]): boolean {
  const iguais = (x: Pontos, y: Pontos) => x === null || y === null ? x === y
    : x.length === y.length && x.every((p, i) => p.every((v, k) => Math.abs(v - y[i][k]) <= ARREDONDA));
  return a.length === b.length && a.every((q, i) => Math.abs(q.t - b[i].t) <= ARREDONDA && iguais(q.d, b[i].d) && iguais(q.e, b[i].e) && iguais(q.p, b[i].p));
}
/** Gravação daqui que é a mesma, tirando o arredondamento e o rosto. */
export const igualA = (quadros: Quadro[]): Amostra | undefined => itens.find(a => mesmosPontos(a.quadros, quadros));

export const temRosto = (quadros: Quadro[]) => quadros.some(q => q.f);
/** Troca os pontos de uma gravação pelos mesmos pontos com o rosto. Devolve false se não havia o que completar. */
export async function completarRosto(id: string, quadros: Quadro[]): Promise<boolean> {
  const a = itens.find(x => x.id === id);
  if (!a || temRosto(a.quadros) || !temRosto(quadros)) return false;
  const nova = { ...a, quadros };
  await executar('readwrite', s => s.put(nova));
  itens = itens.map(x => x === a ? nova : x);
  return true;
}

/** Id de uma gravação a partir dos pontos das mãos e do corpo: os mesmos pontos dão sempre o mesmo id. */
export async function idDosPontos(quadros: Quadro[]): Promise<string> {
  const texto = JSON.stringify(quadros.map(q => [q.t, q.p, q.d, q.e]));
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)))].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const hoje = () => new Date().toISOString().slice(0, 10);

/**
 * Importa um arquivo do próprio app. Repetida é a que tem os mesmos pontos, não o mesmo id: arquivos montados por
 * outros programas costumam repetir o id em sinais diferentes. Campos errados são consertados quando dá.
 * Lança erro se o arquivo não for do formato esperado.
 */
export async function importar(texto: string, arquivo = ''): Promise<Importacao> {
  const j = abrirJson(texto) as { formato?: unknown; amostras?: unknown } | null;
  if (j?.formato !== 'espelho-sinais' || !Array.isArray(j.amostras)) throw new Error('formato');
  const r: Importacao = { novas: [], repetidas: [], completadas: [], recusadas: [] }, trocas = new Map<string, string>();
  const ids = new Set(itens.map(a => a.id));
  for (const x of j.amostras as unknown[]) {
    const o = (x && typeof x === 'object' ? x : {}) as Partial<Amostra>;
    const sinal = (typeof o.sinal === 'string' ? o.sinal.trim().toLowerCase().slice(0, 200) : '') || sinalDoArquivo(arquivo);
    // O leitor de mapas aceita mais variações que o formato do app.
    const quadros = amostraValida(x) ? x.quadros : lerMapas(o.quadros, arquivo, { formato: 1, ritmo: 25 }).mapas[0]?.quadros;
    if (!quadros || !sinal) { r.recusadas.push(sinal || 'sem nome'); continue; }
    const como = igualA(quadros);
    if (como) {
      if (await completarRosto(como.id, quadros)) r.completadas.push(como.sinal);
      else r.repetidas.push({ sinal, como: como.sinal });
      continue;
    }
    const id = typeof o.id === 'string' && UUID.test(o.id) && !ids.has(o.id) ? o.id : await idDosPontos(quadros);
    const limpa: Amostra = {
      id, sinal, quadros,
      origem: o.origem === 'camera' ? 'camera' : 'video',
      data: typeof o.data === 'string' && /^\d{4}-\d\d-\d\d$/.test(o.data) && !Number.isNaN(Date.parse(o.data)) ? o.data : hoje(),
      ...(typeof o.pessoa === 'string' && o.pessoa && { pessoa: o.pessoa }),
      ...(o.fonte && FONTES.includes(o.fonte) && { fonte: o.fonte }),
    };
    await guardar(semNome(limpa, trocas));
    ids.add(id);
    r.novas.push(sinal);
  }
  return r;
}
