// Armazenamento local do caixa (IndexedDB). Trazido de erp-system/src/lib/offline/db.ts.
//
// localStorage não serve: é síncrono (trava o caixa), tem uns 5 MB e só guarda
// texto. A fila de vendas precisa sobreviver a um fechamento abrupto do
// navegador, que é justamente quando ela existe. Por isso a gravação da fila só
// conta como feita quando a transação termina (oncomplete), com durabilidade
// "strict" onde o navegador aceita.

import { cifrar, decifrar, ehCifrado, esquecerChaveEmMemoria, type Cifrado } from './cifra'

const NOME_BANCO = 'smoke-pdv'
const VERSAO = 1

export const LOJA_FILA = 'fila_vendas'
export const LOJA_CACHE = 'cache'
const LOJA_CHAVES = 'chaves'

let conexao: Promise<IDBDatabase> | null = null

function abrir(): Promise<IDBDatabase> {
  if (conexao) return conexao
  conexao = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador'))
      return
    }
    const req = indexedDB.open(NOME_BANCO, VERSAO)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(LOJA_FILA)) {
        const s = db.createObjectStore(LOJA_FILA, { keyPath: 'uuid_local' })
        s.createIndex('por_loja', 'loja_id')
        s.createIndex('por_data', 'criada_em_local')
      }
      if (!db.objectStoreNames.contains(LOJA_CACHE)) db.createObjectStore(LOJA_CACHE, { keyPath: 'chave' })
      if (!db.objectStoreNames.contains(LOJA_CHAVES)) db.createObjectStore(LOJA_CHAVES)
    }
    req.onsuccess = () => {
      const db = req.result
      // outra aba abriu versão nova: solta esta conexão para não travar a atualização
      db.onversionchange = () => {
        db.close()
        conexao = null
      }
      resolve(db)
    }
    req.onerror = () => reject(req.error ?? new Error('Falha ao abrir o banco local'))
    req.onblocked = () => reject(new Error('Banco local bloqueado por outra aba'))
  })
  conexao.catch(() => {
    conexao = null
  })
  return conexao
}

function ler<T>(loja: string, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return abrir().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(db.transaction(loja, 'readonly').objectStore(loja))
        req.onsuccess = () => resolve(req.result as T)
        req.onerror = () => reject(req.error ?? new Error('Falha no banco local'))
      }),
  )
}

/** Escrita: resolve só quando a transação termina (gravado de fato). */
function escrever(loja: string, fn: (s: IDBObjectStore) => void): Promise<void> {
  return abrir().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        let tx: IDBTransaction
        try {
          tx = db.transaction(loja, 'readwrite', { durability: 'strict' })
        } catch {
          tx = db.transaction(loja, 'readwrite')
        }
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('Falha ao gravar no banco local'))
        tx.onabort = () => reject(tx.error ?? new Error('Gravação no banco local cancelada'))
        fn(tx.objectStore(loja))
      }),
  )
}

const pegarChave = (nome: string) => ler<CryptoKey | undefined>(LOJA_CHAVES, (s) => s.get(nome))
const guardarChave = (nome: string, chave: CryptoKey) => escrever(LOJA_CHAVES, (s) => s.put(chave, nome))

export const cifrarLocal = (valor: unknown) => cifrar(valor, pegarChave, guardarChave)
export const decifrarLocal = <T>(c: Cifrado) => decifrar<T>(c, pegarChave, guardarChave)
export { ehCifrado }

// ---------- registros crus ----------

export const gravarRegistro = (loja: string, valor: unknown) => escrever(loja, (s) => s.put(valor))
export const lerRegistro = <T>(loja: string, chave: string) => ler<T | undefined>(loja, (s) => s.get(chave))
export const lerTodos = <T>(loja: string) => ler<T[]>(loja, (s) => s.getAll())
export const apagarRegistro = (loja: string, chave: string) => escrever(loja, (s) => s.delete(chave))
export const limparLoja = (loja: string) => escrever(loja, (s) => s.clear())

// ---------- cache (catálogo da frente, config do caixa) ----------

export async function salvarCache(chave: string, dados: unknown, atualizadoEm: string = new Date().toISOString()) {
  await gravarRegistro(LOJA_CACHE, { chave, dados, atualizado_em: atualizadoEm })
}

export async function lerCache<T>(chave: string): Promise<{ dados: T; atualizado_em: string } | null> {
  const r = await lerRegistro<{ dados: T; atualizado_em: string }>(LOJA_CACHE, chave)
  return r ? { dados: r.dados, atualizado_em: r.atualizado_em } : null
}

/**
 * Apaga o espelho offline (catálogo, config) ao sair da sessão. NÃO toca na
 * fila de vendas (venda não enviada é fato, não cache) nem na chave de cifra.
 */
export async function apagarCacheOffline() {
  await limparLoja(LOJA_CACHE)
}

/** O IndexedDB pode faltar em navegador antigo ou aba anônima com armazenamento bloqueado. */
export async function offlineDisponivel(): Promise<boolean> {
  try {
    await abrir()
    return true
  } catch {
    return false
  }
}

/** Fecha a conexão (teste, troca de usuário). */
export async function fecharBancoLocal() {
  const c = conexao
  conexao = null
  esquecerChaveEmMemoria()
  if (c) (await c.catch(() => null))?.close()
}
