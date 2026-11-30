/*
  Atribuição da venda ao colaborador do link (/loja/<sigla>/v/<colaborador>).

  Fica no localStorage do cliente, presa à loja do link: na outra loja não vale. O último link aberto
  vale; link de colaborador inexistente ou inativo apaga a atribuição. Validade de 7 dias a partir da
  abertura do link (regra a confirmar com a Smoke House: janela da comissão).

  Quem usa:
  - moldura da loja (eco-vitrine): <FaixaColaborador sigla={...} /> logo abaixo do topo;
  - vitrine (E03): useColaboradorDoLink(sigla) para o texto do banner ("a Carla recebe o pedido...");
  - checkout (E09 a E12): lerAtribuicao(sigla) para a mensagem do WhatsApp e o id no pedido.
*/
import { useEffect, useState } from 'react'

export interface Atribuicao {
  /** id do usuário (public.usuarios.id) */
  id: string
  nome: string
  /** sigla da loja do link, em minúsculas ('pnz' | 'lem') */
  sigla: string
  /** quando o link foi aberto (ISO) */
  em: string
}

export const CHAVE_ATRIBUICAO = 'loja.colaborador'
export const EVENTO_ATRIBUICAO = 'loja:colaborador'
export const VALIDADE_DIAS = 7

const avisar = () => window.dispatchEvent(new CustomEvent(EVENTO_ATRIBUICAO))

export function gravarAtribuicao(a: Omit<Atribuicao, 'em'>, agora: Date = new Date()) {
  const valor: Atribuicao = { ...a, sigla: a.sigla.toLowerCase(), em: agora.toISOString() }
  try {
    localStorage.setItem(CHAVE_ATRIBUICAO, JSON.stringify(valor))
  } catch {
    /* navegação privada sem storage: segue sem atribuição */
  }
  avisar()
  return valor
}

export function limparAtribuicao() {
  try {
    localStorage.removeItem(CHAVE_ATRIBUICAO)
  } catch {
    /* sem storage */
  }
  avisar()
}

/** Atribuição válida para a loja (sigla), ou null. Vencida é apagada. */
export function lerAtribuicao(sigla: string | undefined, agora: Date = new Date()): Atribuicao | null {
  let a: Atribuicao | null = null
  try {
    a = JSON.parse(localStorage.getItem(CHAVE_ATRIBUICAO) ?? 'null')
  } catch {
    return null
  }
  if (!a || typeof a.id !== 'string' || typeof a.nome !== 'string' || typeof a.em !== 'string') return null
  const idade = agora.getTime() - new Date(a.em).getTime()
  if (!(idade >= 0 && idade <= VALIDADE_DIAS * 24 * 60 * 60 * 1000)) {
    // sem avisar: a leitura pode acontecer durante o render de outra peça
    try {
      localStorage.removeItem(CHAVE_ATRIBUICAO)
    } catch {
      /* sem storage */
    }
    return null
  }
  return a.sigla === (sigla ?? '').toLowerCase() ? a : null
}

/** Atribuição da loja atual, atualizada quando outro link é aberto (nesta aba ou em outra). */
export function useColaboradorDoLink(sigla: string | undefined) {
  const [a, setA] = useState(() => lerAtribuicao(sigla))
  useEffect(() => {
    const atualizar = () => setA(lerAtribuicao(sigla))
    atualizar()
    window.addEventListener(EVENTO_ATRIBUICAO, atualizar)
    window.addEventListener('storage', atualizar)
    return () => {
      window.removeEventListener(EVENTO_ATRIBUICAO, atualizar)
      window.removeEventListener('storage', atualizar)
    }
  }, [sigla])
  return a
}
