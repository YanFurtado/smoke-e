// D13 · Identificar cliente (F1). Janela aberta pela venda (D04/N01) com F1 e, dentro de Formas de
// pagamento, por cima do pagamento. Quem usa decide o que fazer com o cliente escolhido (definir_cliente_venda).
import { useEffect, useRef, useState } from 'react'
import { Botao, cx, Icone, Janela, Situacao, Tecla, useTamanho, useTeclas, type MapaTeclas } from '@/ui'
import { buscarClientes, ErroRpc, fichaCliente, type FichaCliente } from '@/lib/rpc'
import { BLOQUEADO, PainelFicha } from './PainelFicha'
import { ROTULO_TIPO, telefoneFormatado, tipoDigitado, type TipoBusca } from './formato'

/** Cliente escolhido no F1 (só o que a venda precisa; nada de documento). */
export interface ClienteEscolhido {
  id: string
  nome: string
  telefone: string | null
}

export interface IdentificarClienteProps {
  aberta: boolean
  /**
   * Enter, "Usar na venda" ou dois cliques: o cliente escolhido. null = "Vender sem cliente" ou
   * "Tirar cliente da venda". Pode devolver uma promessa: se ela falhar (ErroRpc), a mensagem aparece na
   * janela e ela continua aberta. Quem chama fecha a janela quando der certo.
   */
  aoEscolher: (cliente: ClienteEscolhido | null) => void | Promise<void>
  /** Esc ou ×: fecha sem mudar nada. */
  aoFechar: () => void
  /** F2 ou "Novo cadastro". Recebe o que foi digitado na busca (o D14 põe no campo certo). */
  aoCadastrar: (textoBusca: string) => void
  /** F4, "Histórico completo" ou clique no nome (D15). Sem ela, o botão fica apagado. */
  aoVerHistorico?: (cliente: ClienteEscolhido) => void
  /** Cliente que já está na venda: troca "Vender sem cliente" por "Tirar cliente da venda". */
  clienteAtual?: { id: string; nome: string } | null
  /** Texto inicial da busca (ex.: voltando do cadastro). */
  textoInicial?: string
}

interface Linha {
  id: string
  nome: string
  telefone: string
  tipo_busca: string
  documento_confere: boolean
  aniversario_dias: number | null
  bloqueado: boolean
  etiquetas: string[]
}

const ESPERA_BUSCA = 150
const ESPERA_FICHA = 80

function mensagem(e: unknown): string {
  return e instanceof ErroRpc ? e.message : 'Erro no servidor. Tente de novo'
}

export function IdentificarCliente({ aberta, ...props }: IdentificarClienteProps) {
  if (!aberta) return null
  return <JanelaIdentificar {...props} />
}

function JanelaIdentificar({ aoEscolher, aoFechar, aoCadastrar, aoVerHistorico, clienteAtual, textoInicial = '' }: Omit<IdentificarClienteProps, 'aberta'>) {
  const tamanho = useTamanho()
  const [texto, setTexto] = useState(textoInicial)
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [tipoServidor, setTipoServidor] = useState<{ texto: string; tipo: TipoBusca } | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erroLista, setErroLista] = useState<string | null>(null)
  const [indice, setIndice] = useState(0)
  const [fichas, setFichas] = useState<Record<string, FichaCliente>>({})
  const [erroFicha, setErroFicha] = useState<string | null>(null)
  const [erroUso, setErroUso] = useState<string | null>(null)
  const [usando, setUsando] = useState(false)
  const itens = useRef<(HTMLLIElement | null)[]>([])
  const primeira = useRef(true)

  // Busca: espera o operador parar de digitar; a resposta velha não sobrescreve a nova.
  useEffect(() => {
    let valido = true
    setCarregando(true)
    const atraso = primeira.current ? 0 : ESPERA_BUSCA
    primeira.current = false
    const t = setTimeout(async () => {
      try {
        const r = (await buscarClientes({ p_texto: texto, p_limite: 20 })) as Linha[]
        if (!valido) return
        setLinhas(r ?? [])
        setTipoServidor(r?.[0] ? { texto, tipo: r[0].tipo_busca as TipoBusca } : null)
        setErroLista(null)
        setIndice(0)
      } catch (e) {
        if (!valido) return
        setLinhas([])
        setErroLista(mensagem(e))
      } finally {
        if (valido) setCarregando(false)
      }
    }, atraso)
    return () => {
      valido = false
      clearTimeout(t)
    }
  }, [texto])

  const linha = linhas[indice] as Linha | undefined
  const ficha = linha ? fichas[linha.id] : undefined

  // Ficha do selecionado (guardada enquanto a janela está aberta).
  useEffect(() => {
    setErroUso(null)
    if (!linha || fichas[linha.id]) {
      setErroFicha(null)
      return
    }
    let valido = true
    const id = linha.id
    const t = setTimeout(async () => {
      try {
        const f = await fichaCliente({ p_cliente_id: id })
        if (valido) {
          setFichas((atual) => ({ ...atual, [id]: f }))
          setErroFicha(null)
        }
      } catch (e) {
        if (valido) setErroFicha(mensagem(e))
      }
    }, ESPERA_FICHA)
    return () => {
      valido = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linha?.id])

  useEffect(() => {
    itens.current[indice]?.scrollIntoView?.({ block: 'nearest' })
  }, [indice])

  const bloqueado = !!(linha?.bloqueado || ficha?.bloqueado)
  const escolhido = (l: Linha): ClienteEscolhido => ({ id: l.id, nome: l.nome, telefone: l.telefone ?? null })

  // Cliente bloqueado não entra na venda: a ficha já mostra "Vendas bloqueadas, fale com o gerente".
  const usar = async (l: Linha | undefined) => {
    if (!l || usando || l.bloqueado || fichas[l.id]?.bloqueado) return
    setUsando(true)
    setErroUso(null)
    try {
      await aoEscolher(escolhido(l))
    } catch (e) {
      setErroUso(mensagem(e))
    } finally {
      setUsando(false)
    }
  }

  const semCliente = async () => {
    if (usando) return
    setUsando(true)
    setErroUso(null)
    try {
      await aoEscolher(null)
    } catch (e) {
      setErroUso(mensagem(e))
    } finally {
      setUsando(false)
    }
  }

  const historico = () => {
    if (linha && aoVerHistorico) aoVerHistorico(escolhido(linha))
  }

  const teclas: MapaTeclas = {
    ArrowDown: () => setIndice((i) => Math.min(i + 1, Math.max(linhas.length - 1, 0))),
    ArrowUp: () => setIndice((i) => Math.max(i - 1, 0)),
    Enter: () => void usar(linha),
    F2: () => aoCadastrar(texto),
    F4: () => historico(),
  }

  const tipo: TipoBusca = tipoServidor && tipoServidor.texto === texto ? tipoServidor.tipo : tipoDigitado(texto)
  const rotuloTipo = tipo === 'recentes' ? null : ROTULO_TIPO[tipo]

  const rodape = (
    <>
      <span className="mr-auto hidden items-center gap-1.5 text-meta text-secundario tablet:inline-flex">
        <Tecla aria-hidden>↑</Tecla>
        <Tecla aria-hidden>↓</Tecla>
        <span className="ml-1">Escolher</span>
      </span>
      <Botao onClick={() => void semCliente()} disabled={usando}>
        {clienteAtual ? 'Tirar cliente da venda' : 'Vender sem cliente'}
      </Botao>
      <Botao tecla="F2" className="max-tablet:hidden" onClick={() => aoCadastrar(texto)}>
        Novo cadastro
      </Botao>
      <Botao tecla="F4" className="max-tablet:hidden" onClick={historico} disabled={!linha || !aoVerHistorico}>
        Histórico completo
      </Botao>
      <Botao variante="principal" tecla={tamanho === 'celular' ? undefined : 'Enter'} onClick={() => void usar(linha)} disabled={!linha || bloqueado || usando}>
        Usar na venda
      </Botao>
    </>
  )

  return (
    <Janela
      aberta
      titulo="Identificar cliente"
      aoFechar={aoFechar}
      largura={tamanho === 'computador' ? 1040 : 1100}
      className="px-0! py-0!"
      rodape={rodape}
    >
      <TeclasDaJanela mapa={teclas} />
      <div className="flex flex-col tablet:grid tablet:h-[min(580px,calc(100dvh-217px))] tablet:grid-cols-[448px_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col gap-3 px-4 pt-4 pb-5 tablet:border-r tablet:border-linha tablet:px-6 tablet:pt-5">
          <CampoBusca texto={texto} aoMudar={setTexto} rotuloTipo={rotuloTipo} />
          <div className="flex min-h-0 flex-col gap-2 tablet:overflow-y-auto">
            {tipo === 'recentes' && linhas.length > 0 && <h3 className="text-meta text-secundario">Últimos atendidos</h3>}
            {erroLista ? (
              <p role="alert" className="py-3 text-corpo text-erro">
                {erroLista}
              </p>
            ) : linhas.length === 0 ? (
              !carregando && (
                <div className="flex flex-col items-start gap-3 py-3">
                  <p className="text-corpo text-secundario">{texto.trim() ? 'Nenhum cliente encontrado' : 'Nenhum cliente atendido ainda'}</p>
                  <Botao tecla={tamanho === 'celular' ? undefined : 'F2'} icone="mais" onClick={() => aoCadastrar(texto)}>
                    Novo cadastro
                  </Botao>
                </div>
              )
            ) : (
              <ul role="listbox" aria-label="Clientes" className="rounded-cartao border border-linha p-1">
                {linhas.map((l, i) => (
                  <li
                    key={l.id}
                    ref={(el) => {
                      itens.current[i] = el
                    }}
                    role="option"
                    aria-selected={i === indice}
                    onClick={() => setIndice(i)}
                    onDoubleClick={() => void usar(l)}
                    className={cx(
                      'flex min-h-14 cursor-pointer items-center gap-3 rounded-controle px-3 py-2',
                      i === indice ? 'selecionado' : 'hover:bg-campo',
                      i > 0 && i !== indice && i - 1 !== indice && 'relative before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-linha',
                    )}
                  >
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="flex min-w-0 items-center gap-2 text-corpo text-tinta">
                        <span className="truncate">{l.nome}</span>
                        {l.aniversario_dias != null && <Icone nome="bolo" rotulo="Aniversário perto" className="text-secundario" />}
                      </span>
                      <span className="font-mono text-celula text-secundario">{telefoneFormatado(l.telefone)}</span>
                    </div>
                    {l.bloqueado && <Situacao tom="erro">Bloqueado</Situacao>}
                    {l.documento_confere && (
                      <span className="inline-flex shrink-0 items-center gap-1.5 text-celula text-secundario">
                        <Icone nome="ok" className="text-positivo" />
                        documento confere
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {linhas.length > 0 && (
              <Botao variante="fantasma" icone="mais" className="self-start tablet:hidden" onClick={() => aoCadastrar(texto)}>
                Novo cadastro
              </Botao>
            )}
          </div>
        </div>

        <div className="min-h-0 border-t border-linha px-4 py-5 tablet:overflow-y-auto tablet:border-t-0 tablet:px-6">
          {linha && ficha ? (
            <PainelFicha ficha={ficha} erro={erroUso} aoVerHistorico={aoVerHistorico ? historico : undefined} />
          ) : linha && erroFicha ? (
            <p role="alert" className="text-corpo text-erro">
              {erroFicha}
            </p>
          ) : linha ? (
            <p className="text-corpo text-apagado" aria-live="polite">
              Abrindo a ficha de {linha.nome}
            </p>
          ) : (
            <p className="text-corpo text-apagado">{erroUso ?? 'Escolha um cliente para ver a ficha'}</p>
          )}
          {linha?.bloqueado && !ficha && <p className="mt-3 text-corpo text-erro">{BLOQUEADO}</p>}
        </div>
      </div>
    </Janela>
  )
}

/** As teclas precisam ficar dentro da Janela (camada de teclado dela). */
function TeclasDaJanela({ mapa }: { mapa: MapaTeclas }) {
  useTeclas(mapa, { tambemEmCampo: true })
  return null
}

function CampoBusca({ texto, aoMudar, rotuloTipo }: { texto: string; aoMudar: (t: string) => void; rotuloTipo: string | null }) {
  return (
    <div className="relative flex h-12 shrink-0 items-center rounded-controle border border-linha-forte bg-cartao transition-colors duration-150 ease-padrao focus-within:border-app focus-within:ring-1 focus-within:ring-app">
      <Icone nome="busca" className="pointer-events-none absolute left-3.5 text-apagado" />
      <input
        type="text"
        role="searchbox"
        aria-label="Buscar cliente"
        placeholder="CPF, CNPJ, telefone ou nome"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="go"
        data-autofoco
        value={texto}
        onChange={(e) => aoMudar(e.target.value)}
        className="h-full w-full min-w-0 rounded-controle bg-transparent pl-10 pr-3 font-mono text-base text-tinta outline-none placeholder:font-sans placeholder:text-apagado focus-visible:outline-none tablet:text-destaque"
      />
      {rotuloTipo && (
        <span data-testid="tipo-busca" className="mr-2.5 shrink-0 rounded-tecla border border-linha-forte bg-campo px-2 py-0.5 text-meta text-secundario">
          {rotuloTipo}
        </span>
      )}
    </div>
  )
}
