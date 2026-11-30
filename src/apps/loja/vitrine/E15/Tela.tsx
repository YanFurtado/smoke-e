/*
  E15 · Link do colaborador: /loja/<sigla>/v/<colaborador>.
  Confere o colaborador no banco, grava a atribuição (atribuicao.ts) e cai na vitrine da loja.
  Colaborador inexistente, inativo ou de outra loja: cai na vitrine sem atribuição (apaga a anterior).
  Sigla desconhecida: vai para a escolha da loja (/loja).
*/
import { useEffect, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { gravarAtribuicao, limparAtribuicao } from './atribuicao'
import { colaboradorDoLink } from './stub-rpc'

const SIGLAS: Record<string, string> = { pnz: 'PNZ', lem: 'LEM' }
const FORMATO_LINK = /^[a-z0-9._-]{2,40}$/

export default function LinkColaborador() {
  const { sigla = '', colaborador = '' } = useParams()
  const navegar = useNavigate()
  const feito = useRef('')

  useEffect(() => {
    // StrictMode roda o efeito duas vezes no desenvolvimento: confere cada link uma vez só
    if (feito.current === `${sigla}/${colaborador}`) return
    feito.current = `${sigla}/${colaborador}`
    const s = sigla.toLowerCase()
    const codigo = SIGLAS[s]
    if (!codigo) {
      navegar('/loja', { replace: true })
      return
    }
    const link = colaborador.trim().toLowerCase()
    const vitrine = () => navegar(`/loja/${s}`, { replace: true })
    if (!FORMATO_LINK.test(link)) {
      limparAtribuicao()
      vitrine()
      return
    }
    colaboradorDoLink(codigo, link)
      .then((c) => {
        if (c) gravarAtribuicao({ id: c.id, nome: c.nome, sigla: s })
        else limparAtribuicao()
      })
      .catch(() => limparAtribuicao()) // sem resposta do banco: não dá para conferir, segue sem atribuição
      .finally(vitrine)
  }, [sigla, colaborador, navegar])

  return (
    <div className="loja grid min-h-[50vh] place-items-center px-4" data-tela="E15">
      <p role="status" className="text-sm text-loja-apagado">
        Abrindo a loja…
      </p>
    </div>
  )
}
