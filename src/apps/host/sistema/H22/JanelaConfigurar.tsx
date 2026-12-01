// Configurar um cartão de integração: só as opções (e-mail, chave PIX, horário...). Segredos não entram aqui.
import { useId, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, CampoSelecao, Chave, Janela, SimNao } from '@/ui'
import {
  contasQueRecebemPix,
  formDe,
  montarConfig,
  TIPOS_CHAVE_PIX,
  validar,
  type Config,
  type ContaH22,
  type DefinicaoCartao,
  type ErrosForm,
  type FormIntegracao,
  type Integracao,
} from './regras'

export interface JanelaConfigurarProps {
  cartao: DefinicaoCartao
  integracao: Integracao
  contas: ContaH22[]
  /** Grava (uma RPC). Devolve o erro para a janela mostrar, ou nada se gravou. */
  aoSalvar: (config: Config) => Promise<string | void>
  aoFechar: () => void
}

const NOTA: Partial<Record<DefinicaoCartao['tipo'], string>> = {
  pix: 'Aqui ficam só o tipo e a chave PIX e a conta. As credenciais da API do banco entram no servidor, não nesta tela',
  backup_nuvem: 'Só o horário e quantas cópias guardar. O destino das cópias é configurado no servidor',
}

export function JanelaConfigurar({ cartao, integracao, contas, aoSalvar, aoFechar }: JanelaConfigurarProps) {
  const idForm = useId()
  const [f, setF] = useState<FormIntegracao>(() => formDe(cartao.tipo, integracao.configuracao))
  const [erros, setErros] = useState<ErrosForm>({})
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)
  const [limpando, setLimpando] = useState(false)
  const configurada = Object.keys(integracao.configuracao).length > 0
  const contasPix = contasQueRecebemPix(contas).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))

  function mudar<K extends keyof FormIntegracao>(campo: K, valor: FormIntegracao[K]) {
    setF((a) => ({ ...a, [campo]: valor }))
    setErros((e) => ({ ...e, [campo]: undefined }))
    setErro(null)
  }

  async function gravar(config: Config) {
    setGravando(true)
    try {
      const e = await aoSalvar(config)
      if (e) setErro(e)
    } finally {
      setGravando(false)
    }
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (gravando) return
    const v = validar(cartao.tipo, f, contas)
    setErros(v)
    if (Object.values(v).some(Boolean)) {
      requestAnimationFrame(() => document.getElementById(idForm)?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    await gravar(montarConfig(cartao.tipo, f))
  }

  const campos = (() => {
    switch (cartao.tipo) {
      case 'central_fornecedor':
        return (
          <>
            <Campo data-autofoco rotulo="E-mail de pedidos" type="email" inputMode="email" value={f.email} onChange={(e) => mudar('email', e.target.value)} erro={erros.email} autoComplete="off" ajuda="Para onde vai o pedido de reposição" />
            <Chave className="w-full flex-row-reverse justify-between" rotulo="Pedido automático no mínimo" ligada={f.pedido_automatico} aoMudar={(v) => mudar('pedido_automatico', v)} />
          </>
        )
      case 'central_cliente':
        return (
          <>
            <Chave className="w-full flex-row-reverse justify-between" rotulo="Mostra as compras" ligada={f.mostra_compras} aoMudar={(v) => mudar('mostra_compras', v)} />
            <Chave className="w-full flex-row-reverse justify-between" rotulo="Mostra o crédito disponível" ligada={f.mostra_credito} aoMudar={(v) => mudar('mostra_credito', v)} />
          </>
        )
      case 'pix':
        return (
          <>
            <CampoSelecao data-autofoco rotulo="Tipo de chave" value={f.tipo_chave} onChange={(e) => mudar('tipo_chave', e.target.value)}>
              {TIPOS_CHAVE_PIX.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.rotulo}
                </option>
              ))}
            </CampoSelecao>
            <Campo rotulo="Chave PIX" mono value={f.chave} onChange={(e) => mudar('chave', e.target.value)} erro={erros.chave} autoComplete="off" spellCheck={false} />
            <CampoSelecao rotulo="Conta que recebe" value={f.conta_id} onChange={(e) => mudar('conta_id', e.target.value)} erro={erros.conta_id}>
              <option value="">Escolha a conta</option>
              {contasPix.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </CampoSelecao>
          </>
        )
      case 'contabilidade':
        return (
          <>
            <Campo data-autofoco rotulo="E-mail do contador" type="email" inputMode="email" value={f.email} onChange={(e) => mudar('email', e.target.value)} erro={erros.email} autoComplete="off" />
            <Campo rotulo="Dia do envio" mono inputMode="numeric" sufixo="de cada mês" value={f.dia} onChange={(e) => mudar('dia', e.target.value.replace(/\D/g, ''))} erro={erros.dia} ajuda={erros.dia ? undefined : 'De 1 a 28'} className="w-48" />
          </>
        )
      case 'backup_nuvem':
        return (
          <>
            <Campo data-autofoco rotulo="Horário" mono inputMode="numeric" placeholder="03:00" value={f.horario} onChange={(e) => mudar('horario', e.target.value)} erro={erros.horario} className="w-40" autoComplete="off" />
            <Campo rotulo="Cópias guardadas" mono inputMode="numeric" value={f.copias} onChange={(e) => mudar('copias', e.target.value.replace(/\D/g, ''))} erro={erros.copias} ajuda={erros.copias ? undefined : 'De 1 a 30'} className="w-40" />
          </>
        )
      default:
        return null
    }
  })()

  return (
    <Janela
      aberta
      titulo={`${cartao.titulo} · Configurar`}
      aoFechar={aoFechar}
      largura={520}
      rodape={
        <>
          {configurada && (
            <Botao variante="perigo" disabled={gravando} onClick={() => setLimpando(true)} className="mr-auto max-tablet:mr-0">
              Limpar
            </Botao>
          )}
          <Botao onClick={aoFechar} tecla="Esc">
            Cancelar
          </Botao>
          <Botao type="submit" form={idForm} variante="principal" disabled={gravando}>
            {gravando ? 'Salvando' : 'Salvar'}
          </Botao>
        </>
      }
    >
      <form id={idForm} noValidate onSubmit={(e) => void enviar(e)} className="flex flex-col gap-4">
        {erro && <Aviso tom="erro" titulo={erro} />}
        {NOTA[cartao.tipo] && <p className="text-meta text-apagado">{NOTA[cartao.tipo]}</p>}
        {campos}
      </form>
      <SimNao
        aberta={limpando}
        titulo="Limpar configuração"
        pergunta={`Limpar a configuração de ${cartao.titulo}?`}
        detalhe="O cartão volta para Falta configurar e as opções gravadas se perdem."
        rotuloSim="Limpar"
        perigo
        aoSim={() => {
          setLimpando(false)
          void gravar({})
        }}
        aoNao={() => setLimpando(false)}
      />
    </Janela>
  )
}
