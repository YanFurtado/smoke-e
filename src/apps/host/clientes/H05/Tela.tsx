// H05 · Editar cliente (/host/clientes/<id>) e Novo cliente (/host/clientes/novo) · CL-04, CL-05.
// Identificação, contato e relacionamento; Crédito do cliente (movimentos e Ajustar crédito); Venda a prazo (limite,
// em aberto, disponível, parcelas e Alterar limite e bloqueio); Excluir cliente. Senha do administrador por
// useAutorizacao; validações do cadastro no campo; sair com alteração não salva pergunta "Descartar alterações?".
import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker, useNavigate, useParams } from 'react-router-dom'
import { ErroRpc, type FichaCliente } from '@/lib/rpc'
import { useAutorizacao, useSessao } from '@/lib/sessao'
import { Aviso, Botao, Campo, CampoSelecao, Chave, cx, Icone, Marcacao, SimNao, useTamanho, useTeclas } from '@/ui'
import { UFS } from '@/apps/caixa/clientes/D14/formato'
import { CartaoCredito, CartaoPrazo } from './Cartoes'
import { carregarCadastro, carregarCredito, carregarHoje, carregarParcelas, gravarCadastro, type MovimentoCredito, type ParcelaCliente } from './dados'
import { AjustarCredito, AlterarLimite, ExcluirCliente } from './Janelas'
import {
  CAMINHO_LISTA,
  CAMPO_DO_ERRO,
  dataDeHoje,
  deFicha,
  FORMULARIO_NOVO,
  mascaraData,
  mascaraDocumento,
  mascaraTelefone,
  mudou,
  validar,
  voltarParaLista,
  type ErrosCliente,
  type FormularioCliente,
} from './regras'

const textoErro = (e: unknown) => (e instanceof ErroRpc ? e.message : e instanceof Error && e.message ? e.message : 'Erro no servidor. Tente de novo')

export default function TelaEditarCliente() {
  const { clienteId = '' } = useParams()
  const celular = useTamanho() === 'celular'
  const novo = clienteId === 'novo'
  const navegar = useNavigate()
  const { sessao, temPermissao } = useSessao()
  const aut = useAutorizacao({ lojaId: sessao?.loja.id })

  const [ficha, setFicha] = useState<FichaCliente | null>(null)
  const [form, setForm] = useState<FormularioCliente>(FORMULARIO_NOVO)
  const [base, setBase] = useState<FormularioCliente>(FORMULARIO_NOVO)
  const [hoje, setHoje] = useState<string | null>(null)
  const [erros, setErros] = useState<ErrosCliente>({})
  const [erroGeral, setErroGeral] = useState<string | null>(null)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(!novo)
  const [tentativa, setTentativa] = useState(0)
  const [salvando, setSalvando] = useState(false)
  const [movimentos, setMovimentos] = useState<MovimentoCredito[] | null>(null)
  const [erroMov, setErroMov] = useState<string | null>(null)
  const [parcelas, setParcelas] = useState<ParcelaCliente[] | null>(null)
  const [erroPar, setErroPar] = useState<string | null>(null)
  const [avisoLimite, setAvisoLimite] = useState<string | null>(null)
  const [janela, setJanela] = useState<'credito' | 'limite' | 'excluir' | null>(null)
  const liberar = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)

  const sujo = mudou(form, base)
  const bloqueio = useBlocker(({ currentLocation, nextLocation }) => sujo && !liberar.current && currentLocation.pathname !== nextLocation.pathname)

  // Aviso do navegador ao fechar a aba com alteração não salva.
  useEffect(() => {
    if (!sujo) return
    const aviso = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', aviso)
    return () => window.removeEventListener('beforeunload', aviso)
  }, [sujo])

  // Crédito e parcelas ficam de fora do formulário: recarregam sem tocar no que a pessoa digitou.
  const recarregarCartoes = useCallback(async () => {
    const [f, c, p] = await Promise.allSettled([carregarCadastro(clienteId), carregarCredito(clienteId), carregarParcelas(clienteId)])
    if (f.status === 'fulfilled') {
      setFicha(f.value.ficha)
      setHoje(dataDeHoje(f.value.agora))
    }
    if (c.status === 'fulfilled') (setMovimentos(c.value), setErroMov(null))
    else setErroMov(textoErro(c.reason))
    if (p.status === 'fulfilled') (setParcelas(p.value), setErroPar(null))
    else setErroPar(textoErro(p.reason))
  }, [clienteId])

  // Primeira carga: o cadastro preenche o formulário. Cliente novo só pede a data de hoje do servidor.
  useEffect(() => {
    let vivo = true
    setErroCarga(null)
    if (novo) {
      setCarregando(false)
      carregarHoje()
        .then((a) => vivo && setHoje(dataDeHoje(a)))
        .catch(() => undefined) // sem a data, o banco ainda confere o nascimento
      return () => {
        vivo = false
      }
    }
    setCarregando(true)
    carregarCadastro(clienteId)
      .then((r) => {
        if (!vivo) return
        const f = deFicha(r.ficha)
        setFicha(r.ficha)
        setForm(f)
        setBase(f)
        setHoje(dataDeHoje(r.agora))
        setCarregando(false)
        void Promise.allSettled([carregarCredito(clienteId), carregarParcelas(clienteId)]).then(([c, p]) => {
          if (!vivo) return
          if (c.status === 'fulfilled') setMovimentos(c.value)
          else setErroMov(textoErro(c.reason))
          if (p.status === 'fulfilled') setParcelas(p.value)
          else setErroPar(textoErro(p.reason))
        })
      })
      .catch((e) => {
        if (!vivo) return
        setErroCarga(textoErro(e))
        setCarregando(false)
      })
    return () => {
      vivo = false
    }
  }, [clienteId, novo, tentativa])

  const voltar = () => navegar(voltarParaLista(novo ? null : clienteId))
  useTeclas({ Esc: voltar }, { ativo: janela === null && bloqueio.state !== 'blocked' && !salvando })

  const muda = <K extends keyof FormularioCliente>(campo: K, valor: FormularioCliente[K]) => {
    setForm((a) => ({ ...a, [campo]: valor }))
    if (campo in erros) setErros((a) => ({ ...a, [campo]: undefined }))
  }

  async function salvar() {
    if (salvando) return
    const e = validar(form, hoje)
    setErros(e)
    setErroGeral(null)
    if (Object.keys(e).length) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    setSalvando(true)
    try {
      const id = await gravarCadastro(novo ? null : clienteId, form)
      liberar.current = true
      navegar(voltarParaLista(id))
    } catch (x) {
      const campo = x instanceof ErroRpc ? CAMPO_DO_ERRO[x.codigo] : undefined
      if (campo) {
        setErros({ [campo]: (x as ErroRpc).message })
        requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      } else setErroGeral(textoErro(x))
    } finally {
      setSalvando(false)
    }
  }

  const titulo = novo ? 'Novo cliente' : 'Editar cliente'
  const rotuloSalvar = novo ? 'Salvar cliente' : 'Salvar alterações'

  if (carregando || erroCarga) {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="text-pagina-celular font-normal text-tinta tablet:text-pagina">{titulo}</h1>
        {erroCarga ? (
          <Aviso
            tom="erro"
            titulo="Não foi possível abrir o cadastro"
            acao={
              <span className="flex gap-2">
                <Botao tamanho="compacto" onClick={() => setTentativa((n) => n + 1)}>
                  Tentar de novo
                </Botao>
                <Botao tamanho="compacto" onClick={() => navegar(CAMINHO_LISTA)}>
                  Voltar
                </Botao>
              </span>
            }
          >
            {erroCarga}
          </Aviso>
        ) : (
          <p className="rounded-cartao border border-linha bg-cartao px-4 py-10 text-center text-corpo text-apagado">Abrindo o cadastro</p>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5 pb-[88px] tablet:pb-0">
      <div className="flex flex-col gap-1">
        <button type="button" onClick={voltar} className="inline-flex w-fit items-center gap-1 text-celula text-secundario hover:text-tinta">
          <Icone nome="seta-esquerda" />
          Clientes
        </button>
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-pagina-celular font-normal text-tinta tablet:text-pagina">{titulo}</h1>
          {!celular && (
            <div className="flex items-center gap-3">
              {sujo && <span className="text-celula text-aviso">Alterações não salvas</span>}
              <Botao tecla="Esc" onClick={voltar}>
                Cancelar
              </Botao>
              <Botao variante="principal" tecla="Enter" type="submit" form="form-cliente" disabled={salvando}>
                {rotuloSalvar}
              </Botao>
            </div>
          )}
        </div>
        {celular && sujo && <span className="text-celula text-aviso">Alterações não salvas</span>}
      </div>

      {erroGeral && <Aviso tom="erro" titulo={erroGeral} />}

      <div className={cx('grid gap-4 tablet:items-start', novo ? 'tablet:max-w-[560px]' : 'tablet:grid-cols-2 computador:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]')}>
        <form
          id="form-cliente"
          ref={formRef}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void salvar()
          }}
          className="flex flex-col gap-4"
        >
          <Secao titulo="Identificação">
            <Campo rotulo="Nome" autoFocus value={form.nome} onChange={(e) => muda('nome', e.target.value)} erro={erros.nome} autoComplete="off" />
            <div className="grid grid-cols-1 gap-3 tablet:grid-cols-2">
              <Campo rotulo="CPF ou CNPJ" mono inputMode="numeric" value={form.documento} onChange={(e) => muda('documento', mascaraDocumento(e.target.value))} erro={erros.documento} autoComplete="off" />
              <Campo rotulo="Nascimento" mono inputMode="numeric" placeholder="dd/mm/aaaa" value={form.nascimento} onChange={(e) => muda('nascimento', mascaraData(e.target.value))} erro={erros.nascimento} autoComplete="off" />
            </div>
          </Secao>

          <Secao titulo="Contato">
            <Campo rotulo="Telefone ou WhatsApp" mono inputMode="tel" value={form.telefone} onChange={(e) => muda('telefone', mascaraTelefone(e.target.value))} erro={erros.telefone} autoComplete="off" />
            <Campo rotulo="E-mail" type="email" value={form.email} onChange={(e) => muda('email', e.target.value)} erro={erros.email} autoComplete="off" />
            <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
              <Campo rotulo="Cidade" value={form.cidade} onChange={(e) => muda('cidade', e.target.value)} autoComplete="off" />
              <CampoSelecao rotulo="Estado" value={form.uf} onChange={(e) => muda('uf', e.target.value)}>
                <option value="" />
                {UFS.map((uf) => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </CampoSelecao>
            </div>
            <Marcacao rotulo="Aceita ofertas pelo WhatsApp" checked={form.aceitaOfertas} onChange={(e) => muda('aceitaOfertas', e.target.checked)} />
          </Secao>

          <Secao titulo="Relacionamento">
            <div className="flex flex-col">
              <Chave ligada={form.sempreVip} aoMudar={(v) => muda('sempreVip', v)} rotulo="Sempre VIP" />
              <Chave ligada={form.bloqueado} aoMudar={(v) => muda('bloqueado', v)} rotulo="Bloquear vendas" sub={form.bloqueado ? 'No F1 aparece "Vendas bloqueadas, fale com o gerente"' : undefined} />
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-celula leading-4 text-secundario">Observação que aparece no F1</span>
              <textarea
                value={form.observacao}
                onChange={(e) => muda('observacao', e.target.value)}
                rows={3}
                className="min-h-[76px] resize-y rounded-controle border border-linha-forte bg-cartao px-3 py-2 text-base text-tinta outline-none placeholder:text-apagado focus:border-app focus:ring-1 focus:ring-app tablet:text-corpo"
              />
            </label>
          </Secao>
        </form>

        {!novo && ficha && (
          <div className="flex flex-col gap-4">
            <CartaoCredito ficha={ficha} movimentos={movimentos} erro={erroMov} aoAjustar={() => setJanela('credito')} />
            <CartaoPrazo ficha={ficha} parcelas={parcelas} erro={erroPar} aviso={avisoLimite} aoAlterar={() => setJanela('limite')} />
            <Botao variante="perigo" icone="lixo" className="self-start max-tablet:w-full" onClick={() => setJanela('excluir')}>
              Excluir cliente
            </Botao>
          </div>
        )}
      </div>

      {celular && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex min-h-[88px] items-center gap-3 border-t border-linha bg-cartao px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <Botao className="flex-1" onClick={voltar}>
            Cancelar
          </Botao>
          <Botao variante="principal" className="flex-1" type="submit" form="form-cliente" disabled={salvando}>
            {novo ? 'Salvar cliente' : 'Salvar'}
          </Botao>
        </div>
      )}

      {ficha && (
        <>
          <AjustarCredito
            aberta={janela === 'credito'}
            aut={aut}
            clienteId={clienteId}
            nome={ficha.nome}
            saldo={ficha.credito_saldo}
            aoFechar={() => setJanela(null)}
            aoSalvar={() => {
              setJanela(null)
              void recarregarCartoes()
            }}
          />
          <AlterarLimite
            aberta={janela === 'limite'}
            aut={aut}
            clienteId={clienteId}
            nome={ficha.nome}
            limite={ficha.prazo.limite}
            emAberto={ficha.prazo.em_aberto}
            bloqueado={ficha.prazo.bloqueado}
            aoFechar={() => setJanela(null)}
            aoSalvar={(aviso) => {
              setJanela(null)
              setAvisoLimite(aviso)
              void recarregarCartoes()
            }}
          />
          <ExcluirCliente
            aberta={janela === 'excluir'}
            aut={aut}
            clienteId={clienteId}
            nome={ficha.nome}
            emAberto={ficha.prazo.em_aberto}
            podeExcluir={temPermissao('clientes.excluir')}
            aoFechar={() => setJanela(null)}
            aoExcluido={() => {
              liberar.current = true
              setJanela(null)
              navegar(CAMINHO_LISTA, { replace: true })
            }}
          />
        </>
      )}
      <SimNao
        aberta={bloqueio.state === 'blocked'}
        pergunta="Descartar alterações?"
        detalhe="Você mudou dados deste cliente e ainda não salvou."
        rotuloSim="Descartar"
        rotuloNao="Continuar editando"
        perigo
        aoSim={() => bloqueio.proceed?.()}
        aoNao={() => bloqueio.reset?.()}
      />
      {aut.janela}
    </div>
  )
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section aria-label={titulo} className="flex flex-col gap-3 rounded-cartao border border-linha bg-cartao p-4 tablet:p-5">
      <h2 className="text-janela font-normal text-tinta">{titulo}</h2>
      {children}
    </section>
  )
}
