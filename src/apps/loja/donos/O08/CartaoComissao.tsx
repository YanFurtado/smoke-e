/*
  "Comissão e custos" (O08, prévia O08_*): a comissão dos colaboradores (usada na área de cada um e no pedido concluído) e
  a margem bruta média estimada (o Financeiro estima o custo dos produtos com ela). Valem para a loja escolhida.
  Limites: comissão de 0 a 50% (o banco recusa acima); margem de 1 a 99% (regra do protótipo; o banco aceita de 0 a 100).
  Ficou de fora da prévia: "Estoque mínimo para alerta", um valor fixo do protótipo que o banco não guarda.
*/
import { useId, useState, type FormEvent } from 'react'
import { BotaoLoja } from '@/ui/loja'
import { Cartao } from '../_comum/pecas'
import { lerPercentualEntre, percentualParaCampo, type ConfigLoja } from './ajustes'
import { AvisoAjuste, LinhaAjuste } from './campos'
import { useSalvarAjustes } from './useSalvarAjustes'

interface Props {
  sigla: string
  lojaId: string
  config: ConfigLoja
  aoGravar: () => void
}

const cent = (n: number) => Math.round(n * 100)

export function CartaoComissao({ sigla, lojaId, config, aoGravar }: Props) {
  const id = useId()
  const salvar = useSalvarAjustes({ sigla, lojaId, aoGravar })
  const assinatura = `${config.comissao_pct}|${config.margem_estimada_pct}`
  const [vista, setVista] = useState(assinatura)
  const [comissao, setComissao] = useState(percentualParaCampo(config.comissao_pct))
  const [margem, setMargem] = useState(percentualParaCampo(config.margem_estimada_pct))
  const [tentou, setTentou] = useState(false)

  // o banco devolveu outros valores (depois de gravar, ou de outro aparelho): os campos acompanham
  if (assinatura !== vista) {
    setVista(assinatura)
    setComissao(percentualParaCampo(config.comissao_pct))
    setMargem(percentualParaCampo(config.margem_estimada_pct))
  }

  const c = lerPercentualEntre(comissao, 0, 50)
  const m = lerPercentualEntre(margem, 1, 99)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setTentou(true)
    if (c === null || m === null) return salvar.dizer('erro', 'Use comissão entre 0 e 50% e margem entre 1 e 99%.')
    if (cent(c) === cent(config.comissao_pct) && cent(m) === cent(config.margem_estimada_pct)) return salvar.dizer('ok', 'Nenhuma alteração para salvar.')
    await salvar.salvar({ comissao_pct: c, margem_estimada_pct: m }, `Ajustes salvos para a loja ${sigla}`)
  }

  return (
    <Cartao titulo="Comissão e custos" rotuloId={id}>
      <form noValidate onSubmit={enviar} aria-labelledby={id} className="grid gap-4">
        <LinhaAjuste id={`${id}-comissao`} rotulo="Comissão dos colaboradores" unidade="%" valor={comissao} aoMudar={setComissao} invalido={tentou && c === null} desativado={salvar.gravando} />
        <LinhaAjuste id={`${id}-margem`} rotulo="Margem bruta média estimada" unidade="%" valor={margem} aoMudar={setMargem} invalido={tentou && m === null} desativado={salvar.gravando} />
        <p className="text-[12.5px] text-loja-apagado">A comissão vale para a área do colaborador; a margem estima o custo no Financeiro.</p>
        <div>
          <BotaoLoja type="submit" variante="verde" tamanho="grande" disabled={salvar.gravando} className="max-tablet:w-full">
            {salvar.gravando ? 'Salvando' : 'Salvar ajustes'}
          </BotaoLoja>
        </div>
        <AvisoAjuste mensagem={salvar.mensagem} />
      </form>
    </Cartao>
  )
}
