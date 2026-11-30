// Cifra da fila offline (AES-GCM, WebCrypto). Trazido de erp-system/src/lib/offline/cifra.ts.
//
// A venda guardada no aparelho tem nome do cliente, CPF e valores. A chave é
// gerada UMA vez por aparelho, marcada como não extraível (o navegador usa a
// chave mas nunca entrega os bytes) e guardada no próprio IndexedDB. Não há
// senha no código nem no localStorage.
//
// O que isto protege: o dado em repouso contra leitura casual do disco ou da
// cópia do perfil do navegador. Quem roda código no aparelho com o perfil
// aberto consegue decifrar, mas esse já teria a sessão.

const NOME_CHAVE = 'fila-aes'

export interface Cifrado {
  __cifrado: true
  iv: Uint8Array
  dados: Uint8Array
}

export type PegarChave = (nome: string) => Promise<CryptoKey | undefined>
export type GuardarChave = (nome: string, chave: CryptoKey) => Promise<unknown>

export function ehCifrado(v: unknown): v is Cifrado {
  return !!v && typeof v === 'object' && (v as Cifrado).__cifrado === true
}

// Uma promessa só por sessão: duas vendas cifradas ao mesmo tempo no primeiro
// uso gerariam duas chaves, e a primeira venda ficaria ilegível.
let chaveEmMemoria: Promise<CryptoKey> | null = null

function obterChave(pegar: PegarChave, guardar: GuardarChave): Promise<CryptoKey> {
  if (!chaveEmMemoria) {
    chaveEmMemoria = (async () => {
      const existente = await pegar(NOME_CHAVE)
      if (existente) return existente
      const nova = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
      await guardar(NOME_CHAVE, nova)
      return nova
    })()
    chaveEmMemoria.catch(() => {
      chaveEmMemoria = null
    })
  }
  return chaveEmMemoria
}

/** Esquece a chave guardada em memória (o banco local foi apagado; teste). */
export function esquecerChaveEmMemoria() {
  chaveEmMemoria = null
}

export async function cifrar(valor: unknown, pegar: PegarChave, guardar: GuardarChave): Promise<Cifrado> {
  const chave = await obterChave(pegar, guardar)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const claro = new TextEncoder().encode(JSON.stringify(valor))
  const buf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, claro)
  return { __cifrado: true, iv, dados: new Uint8Array(buf) }
}

export async function decifrar<T>(c: Cifrado, pegar: PegarChave, guardar: GuardarChave): Promise<T> {
  const chave = await obterChave(pegar, guardar)
  const buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(c.iv) }, chave, new Uint8Array(c.dados))
  return JSON.parse(new TextDecoder().decode(buf)) as T
}
