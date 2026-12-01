// Formulário do fornecedor: Editar (painel ao lado da lista) e Novo. Enter salva; o CNPJ é conferido pelos dígitos
// e não pode repetir; Excluir pede confirmação e tira o fornecedor dos produtos ligados.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, CampoSelecao, SimNao } from '@/ui'
import { cidadeUf, formDe, formVazio, mascaraCnpj, mascaraTelefone, plural, temErro, UFS, validar, type ErrosFornecedor, type FormFornecedor, type Fornecedor } from './regras'

export interface FormularioProps {
  /** null = novo fornecedor. */
  fornecedor: Fornecedor | null
  todos: Fornecedor[]
  /** Produtos ligados (só na edição); undefined enquanto não chegou. */
  produtos?: number
  /** Devolve os erros do banco (ou nada, se gravou). */
  aoSalvar: (f: FormFornecedor) => Promise<ErrosFornecedor | void>
  aoExcluir?: () => Promise<string | void>
  /** Foco no primeiro campo ao abrir (janela). No painel, só quando é novo. */
  focar?: boolean
  aoCancelar?: () => void
  /** Avisa a tela quando há algo digitado que ainda não foi salvo. */
  aoMudarSujo?: (sujo: boolean) => void
}

export function Formulario({ fornecedor, todos, produtos, aoSalvar, aoExcluir, focar, aoCancelar, aoMudarSujo }: FormularioProps) {
  const idForm = useId()
  const razao = useRef<HTMLInputElement>(null)
  const [f, setF] = useState<FormFornecedor>(() => (fornecedor ? formDe(fornecedor) : formVazio()))
  const [erros, setErros] = useState<ErrosFornecedor>({})
  const [gravando, setGravando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)

  useEffect(() => {
    if (focar) razao.current?.focus()
  }, [focar])

  const sujo = JSON.stringify(f) !== JSON.stringify(fornecedor ? formDe(fornecedor) : formVazio())
  useEffect(() => {
    aoMudarSujo?.(sujo)
    return () => aoMudarSujo?.(false)
  }, [sujo]) // eslint-disable-line react-hooks/exhaustive-deps

  function mudar<K extends keyof FormFornecedor>(campo: K, valor: FormFornecedor[K]) {
    setF((a) => ({ ...a, [campo]: valor }))
    setErros((e) => ({ ...e, [campo]: undefined, geral: undefined }))
  }

  async function enviar(e?: FormEvent) {
    e?.preventDefault()
    if (gravando) return
    const v = validar(f, todos, fornecedor?.id ?? null)
    setErros(v)
    if (temErro(v)) {
      requestAnimationFrame(() => document.getElementById(idForm)?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    setGravando(true)
    try {
      const r = await aoSalvar(f)
      if (r) setErros(r)
    } finally {
      setGravando(false)
    }
  }

  async function excluir() {
    setConfirmando(false)
    const e = await aoExcluir?.()
    if (e) setErros({ geral: e })
  }

  return (
    <form id={idForm} noValidate onSubmit={(e) => void enviar(e)} className="flex min-h-0 flex-1 flex-col gap-3">
      {erros.geral && <Aviso tom="erro" titulo={erros.geral} />}
      <Campo ref={razao} rotulo="Razão social" value={f.razao_social} onChange={(e) => mudar('razao_social', e.target.value)} erro={erros.razao_social} maxLength={120} autoComplete="off" />
      <Campo rotulo="CNPJ" mono inputMode="numeric" placeholder="00.000.000/0000-00" value={f.cnpj} onChange={(e) => mudar('cnpj', mascaraCnpj(e.target.value))} erro={erros.cnpj} autoComplete="off" />
      <Campo rotulo="Contato" value={f.contato} onChange={(e) => mudar('contato', e.target.value)} maxLength={80} autoComplete="off" />
      <Campo rotulo="Telefone" mono inputMode="tel" placeholder="(00) 0000-0000" value={f.telefone} onChange={(e) => mudar('telefone', mascaraTelefone(e.target.value))} erro={erros.telefone} autoComplete="off" />
      <Campo rotulo="E-mail" type="email" inputMode="email" value={f.email} onChange={(e) => mudar('email', e.target.value)} erro={erros.email} maxLength={120} autoComplete="off" />
      <div className="grid grid-cols-[minmax(0,1fr)_88px] gap-3">
        <Campo rotulo="Cidade" value={f.cidade} onChange={(e) => mudar('cidade', e.target.value)} maxLength={60} autoComplete="off" />
        <CampoSelecao rotulo="UF" value={f.uf} onChange={(e) => mudar('uf', e.target.value)}>
          <option value=""></option>
          {UFS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </CampoSelecao>
      </div>
      {fornecedor && produtos != null && <p className="text-meta text-apagado">{produtos === 0 ? 'Nenhum produto ligado' : `Ligado a ${plural(produtos, 'produto', 'produtos')}`}</p>}

      <div className="mt-auto flex items-center justify-between gap-3 pt-3">
        {fornecedor && aoExcluir ? (
          <Botao variante="perigo" icone="lixo" onClick={() => setConfirmando(true)}>
            Excluir
          </Botao>
        ) : aoCancelar ? (
          <Botao onClick={aoCancelar}>Cancelar</Botao>
        ) : (
          <span />
        )}
        <Botao type="submit" variante="principal" tecla="Enter" disabled={gravando}>
          {gravando ? 'Salvando' : 'Salvar'}
        </Botao>
      </div>

      <SimNao
        aberta={confirmando}
        titulo="Excluir fornecedor"
        pergunta={`Excluir ${fornecedor?.razao_social ?? 'o fornecedor'}?`}
        detalhe={
          <>
            {fornecedor && [fornecedor.cnpj ? mascaraCnpj(fornecedor.cnpj) : null, cidadeUf(fornecedor)].filter(Boolean).join(' · ')}
            <br />
            {produtos ? `Ele sai do cadastro de ${plural(produtos, 'produto', 'produtos')}.` : 'Ele sai do cadastro dos produtos ligados.'}
          </>
        }
        rotuloSim="Excluir"
        perigo
        aoSim={() => void excluir()}
        aoNao={() => setConfirmando(false)}
      />
    </form>
  )
}
