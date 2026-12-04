/*
  "Vitrine e entrega" (O08): desconto no Pix, promoção 3 por 2, horário de funcionamento e prazo de entrega da loja. É o
  que o site mostra e usa no checkout (loja_lojas, loja_criar_pedido). Não está na prévia, que só tinha comissão e custos;
  usa o mesmo formato de linha e de botão. Desconto de 0 a 30% (o banco recusa acima). O horário vai de meia em meia hora.
*/
import { useId, useState, type FormEvent } from 'react'
import { Chave } from '@/ui'
import { BotaoLoja, CampoLoja } from '@/ui/loja'
import { Cartao, SelecaoLoja } from '../_comum/pecas'
import { formatarHora, lerPercentualEntre, opcoesDeHora, percentualParaCampo, type ConfigLoja, type Horarios } from './ajustes'
import { AvisoAjuste, EtiquetaProvisorio, LinhaAjuste } from './campos'
import { useSalvarAjustes } from './useSalvarAjustes'

interface Props {
  sigla: string
  lojaId: string
  config: ConfigLoja
  aoGravar: () => void
}

const cent = (n: number) => Math.round(n * 100)
const mesmoPar = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1]

export function CartaoVitrine({ sigla, lojaId, config, aoGravar }: Props) {
  const id = useId()
  const salvar = useSalvarAjustes({ sigla, lojaId, aoGravar })
  const assinatura = JSON.stringify([config.desconto_pix_pct, config.promo_3por2, config.horarios.semana, config.horarios.domingo, config.eta])
  const [vista, setVista] = useState(assinatura)
  const [pix, setPix] = useState(percentualParaCampo(config.desconto_pix_pct))
  const [promo, setPromo] = useState(config.promo_3por2)
  const [semana, setSemana] = useState<[number, number]>(config.horarios.semana)
  const [domingo, setDomingo] = useState<[number, number]>(config.horarios.domingo)
  const [eta, setEta] = useState(config.eta ?? '')
  const [tentou, setTentou] = useState(false)

  // o banco devolveu outros valores (depois de gravar, ou de outro aparelho): os campos acompanham
  if (assinatura !== vista) {
    setVista(assinatura)
    setPix(percentualParaCampo(config.desconto_pix_pct))
    setPromo(config.promo_3por2)
    setSemana(config.horarios.semana)
    setDomingo(config.horarios.domingo)
    setEta(config.eta ?? '')
  }

  const p = lerPercentualEntre(pix, 0, 30)
  const horasOk = semana[0] < semana[1] && domingo[0] < domingo[1]
  const prazo = eta.trim()
  const igualAoBanco =
    p !== null &&
    cent(p) === cent(config.desconto_pix_pct) &&
    promo === config.promo_3por2 &&
    mesmoPar(semana, config.horarios.semana) &&
    mesmoPar(domingo, config.horarios.domingo) &&
    prazo === (config.eta ?? '')

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setTentou(true)
    if (p === null) return salvar.dizer('erro', 'Use um desconto no Pix entre 0 e 30%.')
    if (!horasOk) return salvar.dizer('erro', 'O horário de fechar precisa ser depois do de abrir, em cada dia.')
    if (igualAoBanco) return salvar.dizer('ok', 'Nenhuma alteração para salvar.')
    // `horarios` troca o objeto inteiro no banco: o que já existia (outras chaves) vai junto
    const horarios: Horarios = { ...config.horarios, semana, domingo }
    await salvar.salvar({ desconto_pix_pct: p, promo_3por2: promo, horarios, eta: prazo || null }, `Vitrine e entrega salvos para a loja ${sigla}`)
  }

  return (
    <Cartao titulo="Vitrine e entrega" rotuloId={id} lateral={config.provisorio ? <EtiquetaProvisorio /> : undefined}>
      <form noValidate onSubmit={enviar} aria-labelledby={id} className="grid gap-4">
        {config.provisorio && <p className="text-[12.5px] text-loja-apagado">Estes valores vieram do protótipo e ainda não foram confirmados com a loja.</p>}
        <LinhaAjuste id={`${id}-pix`} rotulo="Desconto no Pix" unidade="%" valor={pix} aoMudar={setPix} invalido={tentou && p === null} desativado={salvar.gravando} />
        <Chave ligada={promo} aoMudar={setPromo} rotulo="Promoção 3 por 2" sub="Liga ou desliga o 3 por 2 no site." desativada={salvar.gravando} />
        <CampoLoja
          rotulo="Prazo de entrega"
          placeholder="Ex.: 20 a 60 min"
          ajuda="O prazo de entrega que o site mostra."
          value={eta}
          maxLength={40}
          disabled={salvar.gravando}
          autoComplete="off"
          onChange={(e) => setEta(e.target.value)}
        />
        <Horario rotulo="Segunda a sábado" valor={semana} aoMudar={setSemana} desativado={salvar.gravando} invalido={tentou && semana[0] >= semana[1]} />
        <Horario rotulo="Domingo" valor={domingo} aoMudar={setDomingo} desativado={salvar.gravando} invalido={tentou && domingo[0] >= domingo[1]} />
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

function Horario({ rotulo, valor, aoMudar, desativado, invalido }: { rotulo: string; valor: [number, number]; aoMudar: (v: [number, number]) => void; desativado: boolean; invalido: boolean }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-[13px] font-medium text-loja-secundario">{rotulo}</legend>
      <div className="grid grid-cols-2 gap-3">
        {(['Abre', 'Fecha'] as const).map((qual, i) => (
          <SelecaoLoja
            key={qual}
            visivel
            rotulo={qual}
            valor={String(valor[i])}
            desativado={desativado}
            aoMudar={(v) => aoMudar(i === 0 ? [Number(v), valor[1]] : [valor[0], Number(v)])}
            opcoes={opcoesDeHora(valor[i]).map((h) => ({ valor: String(h), rotulo: formatarHora(h) }))}
          />
        ))}
      </div>
      {invalido && <p className="text-xs font-medium text-loja-erro">O horário de fechar precisa ser depois do de abrir.</p>}
    </fieldset>
  )
}
