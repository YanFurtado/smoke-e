/*
  Gravar as regras da loja (salvar_ajustes_loja) para os cartões "Comissão e custos" e "Vitrine e entrega" (O08).
  Um envio por vez (trava síncrona). A RPC não tem p_uuid_local, mas gravar o mesmo valor duas vezes é inofensivo;
  mesmo assim, resposta perdida não vira afirmação: a tela lê a loja de novo e compara com o que enviou (ajustes.ts).
*/
import { useState } from 'react'
import { respostaIncerta, useAcao } from '../_comum/gravacao'
import { mensagemDoErro } from '../_comum/useDados'
import { conferirAjustes, lerConfig, tentar, type DadosAjustes } from './ajustes'
import type { Mensagem } from './campos'
import { gravarAjustes } from './escrever'

export function useSalvarAjustes({ sigla, lojaId, aoGravar }: { sigla: string; lojaId: string; aoGravar: () => void }) {
  const acao = useAcao()
  const [mensagem, setMensagem] = useState<Mensagem>(null)
  const dizer = (tipo: 'ok' | 'erro', texto: string) => setMensagem({ tipo, texto })

  /** `ok` é a frase de sucesso ("Ajustes salvos para a loja PNZ"). */
  async function salvar(dados: DadosAjustes, ok: string) {
    setMensagem(null)
    const r = await acao.rodar(() => gravarAjustes(sigla, dados))
    if (!r) return
    if (r.ok) {
      dizer('ok', ok)
      return aoGravar()
    }
    if (!respostaIncerta(r.erro)) return dizer('erro', mensagemDoErro(r.erro))
    const conf = conferirAjustes(dados, await tentar(() => lerConfig(lojaId)))
    if (conf === 'gravado') {
      dizer('ok', `${ok} (conferido no banco)`)
      return aoGravar()
    }
    if (conf === 'diferente') return dizer('erro', 'A conexão falhou e o banco continua com valores diferentes dos enviados. Pode salvar de novo.')
    dizer('erro', 'Sem resposta do servidor e não foi possível confirmar se foi gravado. Pode salvar de novo: gravar o mesmo valor duas vezes não faz mal.')
  }

  return { gravando: acao.gravando, mensagem, dizer, salvar }
}
