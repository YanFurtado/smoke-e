// Janela "Regras das etiquetas" (HOST › Clientes). Os valores ficam em config_geral e valem para o F1 e para esta
// tela; salvar recalcula as etiquetas de todos os clientes no banco. Inativo precisa ter mais dias que Sumido.
import { useState } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { autorizacaoCancelada, useAutorizacao } from '@/lib/sessao'
import { Aviso, Botao, Campo, Janela } from '@/ui'
import { gravarRegras } from './dados'
import type { RegrasEtiquetas } from './regras'

export interface RegrasEtiquetasProps {
  aberta: boolean
  regras: RegrasEtiquetas
  lojaId?: string | null
  /** Depois de gravar: a tela recarrega quadros, contagens e lista. */
  aoSalvar: () => void
  aoFechar: () => void
}

type Texto = Record<keyof RegrasEtiquetas, string>

const paraTexto = (r: RegrasEtiquetas): Texto => ({
  etiqueta_vip_valor: String(r.etiqueta_vip_valor).replace('.', ','),
  etiqueta_vip_dias: String(r.etiqueta_vip_dias),
  etiqueta_recorrente_semanas: String(r.etiqueta_recorrente_semanas),
  etiqueta_sumido_dias: String(r.etiqueta_sumido_dias),
  etiqueta_inativo_dias: String(r.etiqueta_inativo_dias),
  etiqueta_aniversario_dias: String(r.etiqueta_aniversario_dias),
})

const inteiro = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t.trim()) : null)
const dinheiro = (t: string) => {
  const limpo = t.trim().replace(/\./g, '').replace(',', '.')
  return /^\d+(\.\d{1,2})?$/.test(limpo) ? Number(limpo) : null
}

/** Confere os campos e devolve as regras prontas ou a mensagem de cada campo errado. */
export function validarRegras(t: Texto): { regras?: RegrasEtiquetas; erros: Partial<Record<keyof RegrasEtiquetas, string>> } {
  const erros: Partial<Record<keyof RegrasEtiquetas, string>> = {}
  const valor = dinheiro(t.etiqueta_vip_valor)
  const vipDias = inteiro(t.etiqueta_vip_dias)
  const semanas = inteiro(t.etiqueta_recorrente_semanas)
  const sumido = inteiro(t.etiqueta_sumido_dias)
  const inativo = inteiro(t.etiqueta_inativo_dias)
  const aniversario = inteiro(t.etiqueta_aniversario_dias)
  if (valor == null || valor <= 0) erros.etiqueta_vip_valor = 'Informe um valor maior que zero'
  if (vipDias == null || vipDias <= 0) erros.etiqueta_vip_dias = 'Informe os dias (maior que zero)'
  if (semanas == null || semanas < 1 || semanas > 12) erros.etiqueta_recorrente_semanas = 'De 1 a 12 semanas'
  if (sumido == null || sumido <= 0) erros.etiqueta_sumido_dias = 'Informe os dias (maior que zero)'
  if (inativo == null || inativo <= 0) erros.etiqueta_inativo_dias = 'Informe os dias (maior que zero)'
  else if (sumido != null && sumido > 0 && inativo <= sumido) erros.etiqueta_inativo_dias = 'Inativo precisa ter mais dias que Sumido'
  if (aniversario == null || aniversario < 0 || aniversario > 31) erros.etiqueta_aniversario_dias = 'De 0 a 31 dias'
  if (Object.keys(erros).length) return { erros }
  return {
    erros,
    regras: {
      etiqueta_vip_valor: valor!,
      etiqueta_vip_dias: vipDias!,
      etiqueta_recorrente_semanas: semanas!,
      etiqueta_sumido_dias: sumido!,
      etiqueta_inativo_dias: inativo!,
      etiqueta_aniversario_dias: aniversario!,
    },
  }
}

export function RegrasEtiquetasJanela({ aberta, ...props }: RegrasEtiquetasProps) {
  if (!aberta) return null
  return <Aberta {...props} />
}

function Aberta({ regras, lojaId, aoSalvar, aoFechar }: Omit<RegrasEtiquetasProps, 'aberta'>) {
  const aut = useAutorizacao({ lojaId })
  const [t, setT] = useState<Texto>(() => paraTexto(regras))
  const [erros, setErros] = useState<ReturnType<typeof validarRegras>['erros']>({})
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)
  const muda = (campo: keyof RegrasEtiquetas) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setT((a) => ({ ...a, [campo]: e.target.value }))
    setErros((a) => ({ ...a, [campo]: undefined }))
  }

  async function salvar() {
    if (gravando) return
    const v = validarRegras(t)
    setErros(v.erros)
    setErro(null)
    if (!v.regras) return
    setGravando(true)
    try {
      await aut.executar('clientes.regras_etiquetas', 'Alterar as regras das etiquetas', (token) => gravarRegras(v.regras!, token))
      aoSalvar()
    } catch (e) {
      if (!autorizacaoCancelada(e)) setErro(e instanceof ErroRpc ? e.message : 'Erro no servidor. Tente de novo')
    } finally {
      setGravando(false)
    }
  }

  return (
    <>
      <Janela
        aberta
        titulo="Regras das etiquetas"
        aoFechar={aoFechar}
        largura={560}
        rodape={
          <>
            <Botao onClick={aoFechar}>Cancelar</Botao>
            <Botao variante="principal" onClick={() => void salvar()} disabled={gravando}>
              Salvar regras
            </Botao>
          </>
        }
      >
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            void salvar()
          }}
        >
          <p className="text-celula text-secundario">As etiquetas são calculadas pelas compras e atualizadas sozinhas. Ao salvar, todos os clientes são recalculados.</p>
          {erro && <Aviso tom="erro" titulo={erro} />}
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-corpo font-medium text-tinta">VIP</legend>
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Gastou a partir de (R$)" inputMode="decimal" mono value={t.etiqueta_vip_valor} onChange={muda('etiqueta_vip_valor')} erro={erros.etiqueta_vip_valor} />
              <Campo rotulo="Nos últimos (dias)" inputMode="numeric" mono value={t.etiqueta_vip_dias} onChange={muda('etiqueta_vip_dias')} erro={erros.etiqueta_vip_dias} />
            </div>
            <p className="text-meta text-apagado">Quem está marcado "Sempre VIP" no cadastro continua VIP.</p>
          </fieldset>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-corpo font-medium text-tinta">Recorrente</legend>
            <Campo rotulo="Compra pelo menos 1 vez por semana, nas últimas (semanas)" inputMode="numeric" mono value={t.etiqueta_recorrente_semanas} onChange={muda('etiqueta_recorrente_semanas')} erro={erros.etiqueta_recorrente_semanas} />
          </fieldset>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-corpo font-medium text-tinta">Sumido e Inativo</legend>
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Sumido: sem comprar há mais de (dias)" inputMode="numeric" mono value={t.etiqueta_sumido_dias} onChange={muda('etiqueta_sumido_dias')} erro={erros.etiqueta_sumido_dias} />
              <Campo rotulo="Inativo: sem comprar há mais de (dias)" inputMode="numeric" mono value={t.etiqueta_inativo_dias} onChange={muda('etiqueta_inativo_dias')} erro={erros.etiqueta_inativo_dias} />
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-corpo font-medium text-tinta">Aniversário</legend>
            <Campo rotulo="Avisa nos próximos (dias)" inputMode="numeric" mono value={t.etiqueta_aniversario_dias} onChange={muda('etiqueta_aniversario_dias')} erro={erros.etiqueta_aniversario_dias} />
          </fieldset>
          <button type="submit" hidden />
        </form>
      </Janela>
      {aut.janela}
    </>
  )
}
