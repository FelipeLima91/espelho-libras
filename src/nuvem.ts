import type { SupabaseClient } from '@supabase/supabase-js';
import { amostraValida, nomesDe, type Amostra } from './core';

/**
 * Cópia das gravações no Supabase. Só pontos, e só quando a pessoa toca em Enviar.
 * A chave é a pública: quem protege os dados são as regras em supabase/migrations.
 * A biblioteca só é baixada quando alguém usa a conta.
 */
const URL_BANCO = 'https://jxludrzkaybnmwrxcacq.supabase.co';
const CHAVE_PUBLICA = 'sb_publishable_BV01vqvL1V9OeODF6DikXQ_DDucoznX';
const SESSAO = 'espelho-sinais-conta';
const VERSAO = 1;
const PAGINA = 1000;
const LOTE = 10;
/** O que pode estar também no aparelho. O Signbank foi anexado pelo app e depois virou base: não precisa ir de novo. */
const ENVIADAS = 'base.is.null,base.eq.signbank';

let cliente: Promise<SupabaseClient> | null = null;
const conectar = () => cliente ??= import('@supabase/supabase-js')
  .then(m => m.createClient(URL_BANCO, CHAVE_PUBLICA, { auth: { storageKey: SESSAO, detectSessionInUrl: false } }))
  .catch(() => { cliente = null; throw new Error('Sem conexão com o banco. Confira a internet.'); });

function traduzir(e: { message: string; code?: string }): Error {
  if (e.code === 'invalid_credentials') return new Error('E-mail ou senha incorretos.');
  if (e.code === '42501') return new Error('Esta conta ainda não tem autorização para enviar.');
  if (/fetch|network/i.test(e.message)) return new Error('Sem conexão com o banco. Confira a internet.');
  return new Error(`O banco recusou: ${e.message}`);
}

/** E-mail da conta aberta neste aparelho, ou null. */
export async function conta(): Promise<string | null> {
  try { if (!localStorage.getItem(SESSAO)) return null; } catch { return null; }
  const { data } = await (await conectar()).auth.getSession();
  return data.session?.user.email ?? null;
}

export async function entrar(email: string, password: string): Promise<void> {
  const { error } = await (await conectar()).auth.signInWithPassword({ email, password });
  if (error) throw traduzir(error);
}

/** Sai só deste aparelho. */
export async function sair(): Promise<void> {
  await (await conectar()).auth.signOut({ scope: 'local' });
  noBanco = null;
}

/** O que já se sabe que está no banco, para não perguntar de novo a cada vez que a tela inicial abre. */
let noBanco: Set<string> | null = null;
/** Quantas gravações do aparelho ainda não estão no banco. */
export async function faltaEnviar(amostras: readonly Amostra[]): Promise<number> {
  const ja = noBanco ??= new Set(await idsNoBanco());
  return amostras.filter(a => !ja.has(a.id)).length;
}

/** Ids do que é do app ou foi anexado por ele. */
async function idsNoBanco(): Promise<string[]> {
  const ids: string[] = [], tabela = (await conectar()).from('gravacoes');
  for (let n = 0; ; n += PAGINA) { // o banco devolve no máximo 1000 linhas por vez
    const { data, error } = await tabela.select('id').or(ENVIADAS).order('id').range(n, n + PAGINA - 1);
    if (error) throw traduzir(error);
    for (const l of data) ids.push(l.id as string);
    if (data.length < PAGINA) return ids;
  }
}

/** Baixa do banco as gravações pedidas, aos poucos, e entrega cada uma. `todas` traz também as que o aparelho não tem. */
export async function baixar(tem: ReadonlySet<string>, semRosto: readonly string[], todas: boolean, receber: (a: Amostra) => Promise<void>, aoAvancar?: (pct: number) => void): Promise<void> {
  const faltam = todas ? (await idsNoBanco()).filter(id => !tem.has(id)) : [], ids = [...semRosto, ...faltam];
  for (let n = 0; n < ids.length; n += LOTE) {
    const { data, error } = await (await conectar()).from('gravacoes').select('id,sinal,origem,data,quadros,pessoa,fonte').or(ENVIADAS).in('id', ids.slice(n, n + LOTE));
    if (error) throw traduzir(error);
    for (const { pessoa, ...a } of data) {
      noBanco?.add(a.id);
      const amostra = pessoa ? { ...a, pessoa } : a;
      if (amostraValida(amostra)) await receber(amostra);
    }
    aoAvancar?.(100 * Math.min(1, (n + LOTE) / ids.length));
  }
}

/** Envia o que ainda não está no banco e devolve quantas gravações foram. Repetir não duplica. */
export async function enviar(amostras: readonly Amostra[], aoAvancar: (pct: number) => void): Promise<number> {
  const tabela = (await conectar()).from('gravacoes');
  const ja = noBanco = new Set(await idsNoBanco());
  const novas = amostras.filter(a => !ja.has(a.id));
  for (const [i, a] of novas.entries()) {
    const { error: falha } = await tabela.upsert(
      { id: a.id, sinal: a.sinal, origem: a.origem, data: a.data, versao: VERSAO, quadros: a.quadros, pessoa: a.pessoa ?? null, fonte: a.fonte ?? 'nossa' },
      { onConflict: 'dono,id', ignoreDuplicates: true });
    if (falha) throw traduzir(falha);
    ja.add(a.id);
    aoAvancar(100 * (i + 1) / novas.length);
  }
  return novas.length;
}

export async function apagarSinal(sinal: string): Promise<void> {
  const { error } = await (await conectar()).from('gravacoes').delete().in('sinal', nomesDe(sinal)).is('base', null);
  if (error) throw traduzir(error);
}
