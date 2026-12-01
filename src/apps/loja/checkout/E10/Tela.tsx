/*
  E10 · Checkout · entrega (/loja/<sigla>/checkout/entrega).
  Lê o rascunho da E09 (sem dados válidos, volta para a E09), escolhe retirar na loja (grátis, com horário)
  ou receber em casa (bairro com taxa de loja_lojas(), rua, número, complemento e referência; prazo da loja).
  Grava a entrega no rascunho a cada mudança e "Continuar" abre a E11 (pagamento). Esc volta para a loja.
*/
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Icone, useTamanho, useTeclas } from '@/ui'
import { reais } from '@/ui/formato'
import { BotaoLoja, CampoLoja, TituloPincel } from '@/ui/loja'
import { caminhoLoja } from '@/apps/loja/_moldura/caminhos'
import { useLojaAtual } from '@/apps/loja/_moldura/contexto'
import { caminhoCheckout } from '../E09/caminhos'
import { useItensDoResumo } from '../E09/itens'
import { gravarRascunho, lerRascunho, type RascunhoPedido } from '../E09/rascunho'
import { ResumoLateral, ResumoRecolhido } from '../E09/Resumo'
import { calcularTotais } from '../E09/totais'
import { horariosRetirada, useBairros, validarEntrega, type EntregaRascunho, type ErrosEntrega } from './entrega'

const ETAPAS = ['Seus dados', 'Entrega', 'Pagamento'] as const

function Etapas({ atual }: { atual: number }) {
  return (
    <ol aria-label="Etapas do pedido" className="mt-3 flex items-center gap-1.5 whitespace-nowrap text-xs tablet:gap-3 tablet:text-sm">
      {ETAPAS.map((e, i) => {
        const n = i + 1
        const on = n === atual
        const feita = n < atual
        return (
          <li key={e} className="flex items-center gap-1.5 tablet:gap-3" aria-current={on ? 'step' : undefined}>
            {i > 0 && <span aria-hidden className="h-px w-3 bg-loja-linha-forte tablet:w-8" />}
            <span
              className={`grid size-6 place-items-center rounded-full text-xs font-semibold ${
                feita ? 'bg-loja-preto text-white' : on ? 'bg-loja-verde-botao text-white' : 'bg-loja-campo text-loja-secundario'
              }`}
            >
              {feita ? <Icone nome="ok" tamanho={14} rotulo="feita" /> : n}
            </span>
            <span className={on ? 'font-semibold text-loja-texto' : 'text-loja-secundario'}>{e}</span>
          </li>
        )
      })}
    </ol>
  )
}

function EtapaFechada({ titulo }: { titulo: string }) {
  return (
    <section aria-label={titulo} aria-disabled="true" className="flex min-h-14 items-center justify-between rounded-cartao border border-loja-linha bg-loja-campo px-4 py-4 tablet:min-h-[70px] tablet:px-6">
      <h2 className="text-base font-semibold text-loja-apagado tablet:text-lg">{titulo}</h2>
      <Icone nome="cadeado" tamanho={18} rotulo="Preencha a etapa anterior" className="text-loja-apagado" />
    </section>
  )
}

function OpcaoEntrega(p: { valor: EntregaRascunho['tipo']; atual: EntregaRascunho['tipo']; titulo: string; detalhe: string; desligada?: boolean; aoEscolher: () => void }) {
  const on = p.valor === p.atual
  return (
    <label
      className={`flex min-h-[68px] cursor-pointer items-start gap-3 rounded-cartao border-[1.5px] px-4 py-3.5 transition-colors ${
        p.desligada ? 'cursor-not-allowed border-loja-linha bg-loja-campo opacity-70' : on ? 'border-loja-verde-botao bg-app-suave' : 'border-loja-linha bg-loja-cartao hover:border-loja-linha-forte'
      }`}
    >
      <input type="radio" name="tipo" value={p.valor} checked={on} disabled={p.desligada} onChange={p.aoEscolher} className="mt-1 size-[18px] shrink-0 accent-loja-verde-botao" />
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold">{p.titulo}</span>
        <span className="mt-0.5 block text-[13px] text-loja-secundario">{p.detalhe}</span>
      </span>
    </label>
  )
}

function Mensagem({ id, children }: { id: string; children?: ReactNode }) {
  return children ? (
    <p id={id} className="text-[13px] text-loja-erro">
      {children}
    </p>
  ) : null
}

export default function CheckoutEntrega() {
  const { loja, sigla, carrinho, colaborador, painel, abrirPainel } = useLojaAtual()
  const navegar = useNavigate()
  const celular = useTamanho() === 'celular'
  const rascunho = useRef<RascunhoPedido | null>(lerRascunho(sigla))
  const { bairros, estado: estadoBairros, tentarDeNovo } = useBairros(loja.codigo)
  const horarios = useMemo(() => horariosRetirada(loja.horario), [loja.horario])
  const anterior = rascunho.current?.entrega as EntregaRascunho | undefined
  const [entrega, setEntrega] = useState<EntregaRascunho>(() => ({
    tipo: anterior?.tipo ?? 'retirada',
    horario: anterior?.horario && horarios.includes(anterior.horario) ? anterior.horario : horarios[0],
    bairro: anterior?.bairro ?? '',
    rua: anterior?.rua ?? '',
    numero: anterior?.numero ?? '',
    complemento: anterior?.complemento ?? '',
    referencia: anterior?.referencia ?? '',
    taxa: 0,
  }))
  const [erros, setErros] = useState<ErrosEntrega>({})
  const [tentou, setTentou] = useState(false)
  const refs = { bairro: useRef<HTMLSelectElement>(null), rua: useRef<HTMLInputElement>(null), numero: useRef<HTMLInputElement>(null) }

  const semEntrega = estadoBairros === 'pronto' && bairros.length === 0
  const taxa = entrega.tipo === 'entrega' ? (bairros.find((b) => b.nome === entrega.bairro)?.taxa ?? 0) : 0
  const { itens, estado } = useItensDoResumo(loja.codigo, carrinho.itens)
  const totais = useMemo(
    () =>
      calcularTotais(
        itens.map((i) => ({ produtoId: i.produtoId, preco: i.preco, quantidade: i.quantidade, promocao3por2: i.info?.promocao3por2 })),
        { promo3por2: loja.promo3por2, descontoPixPct: loja.descontoPixPct },
        { pix: true, taxaEntrega: taxa },
      ),
    [itens, loja.promo3por2, loja.descontoPixPct, taxa],
  )

  // a loja sem bairros cadastrados não entrega pelo site: volta para retirada
  useEffect(() => {
    if (semEntrega && entrega.tipo === 'entrega') setEntrega((e) => ({ ...e, tipo: 'retirada' }))
  }, [semEntrega, entrega.tipo])

  useEffect(() => {
    const r = rascunho.current
    if (!r) return
    const valor: EntregaRascunho =
      entrega.tipo === 'retirada'
        ? { tipo: 'retirada', horario: entrega.horario, taxa: 0 }
        : { ...entrega, horario: undefined, rua: entrega.rua?.trim(), numero: entrega.numero?.trim(), taxa }
    const valida = (valor.tipo === 'retirada' || estadoBairros === 'pronto') && Object.keys(validarEntrega(valor, bairros)).length === 0
    rascunho.current = gravarRascunho({ ...r, entrega: valor as unknown as Record<string, unknown>, etapas: { ...r.etapas, entrega: valida } })
  }, [entrega, taxa, bairros, estadoBairros])

  useTeclas({ Esc: () => navegar(caminhoLoja.inicio(sigla)) }, { ativo: !painel })

  const r = rascunho.current
  if (carrinho.itens.length === 0 || !r?.cliente || !r.etapas.dados) return <Navigate to={caminhoCheckout.dados(sigla)} replace />

  const mudar = (campo: keyof EntregaRascunho, valor: string) => {
    const nova = { ...entrega, [campo]: valor }
    setEntrega(nova)
    if (tentou) setErros(validarEntrega(nova, bairros))
  }

  const continuar = (ev: FormEvent) => {
    ev.preventDefault()
    setTentou(true)
    const encontrados = validarEntrega(entrega, bairros)
    setErros(encontrados)
    const primeiro = (['bairro', 'rua', 'numero'] as const).find((c) => encontrados[c])
    if (primeiro) {
      refs[primeiro].current?.focus()
      return
    }
    if (encontrados.horario) return
    navegar(caminhoCheckout.pagamento(sigla))
  }

  const linhaEntrega =
    entrega.tipo === 'retirada'
      ? { rotulo: 'Retirada na loja', valor: 'Grátis' }
      : entrega.bairro && taxa
        ? { rotulo: `Entrega · ${entrega.bairro}`, valor: reais(taxa) }
        : { rotulo: 'Entrega', valor: 'escolha o bairro' }

  const resumo = {
    codigoLoja: loja.codigo,
    itens,
    totais,
    descontoPixPct: loja.descontoPixPct,
    entrega: linhaEntrega,
    semDados: estado === 'sem_dados',
    carregando: estado === 'carregando',
    colaborador: colaborador?.nome ?? null,
    editarCarrinho: () => abrirPainel('carrinho'),
  }
  const whatsBairro = `https://wa.me/${loja.whatsapp}?text=${encodeURIComponent(`Olá, Smoke House ${loja.codigo}! Meu bairro não está na lista do site. Vocês entregam em `)}`

  return (
    <div className="mx-auto max-w-[1264px] px-4 pt-4 pb-12 tablet:px-8 tablet:pt-8" data-tela="E10">
      <nav aria-label="Você está em" className="text-[13px] text-loja-apagado">
        <Link to={caminhoLoja.inicio(sigla)} className="text-loja-secundario underline underline-offset-2 hover:text-loja-texto">
          Voltar para a loja
        </Link>
        <span aria-hidden className="mx-2">
          /
        </span>
        <span aria-current="page">Finalizar pedido</span>
      </nav>

      <div className="mt-4 grid gap-6 tablet:grid-cols-[minmax(0,1fr)_316px] computador:grid-cols-[minmax(0,1fr)_380px] computador:gap-8">
        <div className="min-w-0">
          <TituloPincel como="h1" tamanho="pagina">
            Finalizar <em>pedido</em>
          </TituloPincel>
          <Etapas atual={2} />

          {celular && (
            <div className="mt-4">
              <ResumoRecolhido {...resumo} />
            </div>
          )}

          <section aria-label="1. Seus dados" className="mt-4 rounded-cartao border border-loja-linha bg-loja-cartao px-4 py-4 tablet:mt-6 tablet:px-6 tablet:py-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold tablet:text-lg">1. Seus dados</h2>
              <Link to={caminhoCheckout.dados(sigla)} className="text-[13px] font-semibold text-loja-verde-escuro hover:underline" aria-label="Alterar seus dados">
                Alterar
              </Link>
            </div>
            <p className="mt-1.5 text-sm text-loja-secundario">
              {r.cliente.nome} · {r.cliente.whatsapp}
            </p>
          </section>

          <form noValidate onSubmit={continuar} aria-labelledby="e10-titulo" className="mt-4 rounded-cartao border-[1.5px] border-loja-verde-botao bg-loja-cartao p-4 tablet:p-6">
            <h2 id="e10-titulo" className="text-lg font-semibold tablet:text-xl">
              2. Entrega ou retirada
            </h2>

            <fieldset className="mt-4">
              <legend className="sr-only">Como você quer receber</legend>
              <div className="grid gap-3 tablet:grid-cols-2">
                <OpcaoEntrega valor="retirada" atual={entrega.tipo} titulo="Retirar na loja" detalhe={`Grátis · ${loja.enderecoCurto}`} aoEscolher={() => mudar('tipo', 'retirada')} />
                <OpcaoEntrega
                  valor="entrega"
                  atual={entrega.tipo}
                  titulo="Receber em casa"
                  detalhe={semEntrega ? 'Combine a entrega pelo WhatsApp da loja' : `${loja.prazoEntrega} · taxa por bairro`}
                  desligada={semEntrega}
                  aoEscolher={() => mudar('tipo', 'entrega')}
                />
              </div>
            </fieldset>

            {entrega.tipo === 'retirada' ? (
              <fieldset className="mt-5">
                <legend className="text-[13px] font-medium text-loja-secundario">Quando você vem buscar?</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {horarios.map((h) => (
                    <label
                      key={h}
                      className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-controle border-[1.5px] px-3.5 text-sm ${
                        entrega.horario === h ? 'border-loja-verde-botao bg-app-suave font-medium' : 'border-loja-linha bg-loja-cartao'
                      }`}
                    >
                      <input type="radio" name="horario" value={h} checked={entrega.horario === h} onChange={() => mudar('horario', h)} className="accent-loja-verde-botao" />
                      {h}
                    </label>
                  ))}
                </div>
                <Mensagem id="e10-horario">{erros.horario}</Mensagem>
                <p className="mt-3 text-[13px] leading-5 text-loja-secundario">
                  {loja.endereco}. Apresente o número do pedido e um documento com foto.
                </p>
              </fieldset>
            ) : (
              <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-4 tablet:gap-4">
                <div className="flex flex-col gap-1.5 col-span-2">
                  <label htmlFor="e10-bairro" className="text-[13px] font-medium text-loja-secundario">
                    Bairro
                  </label>
                  <div className="relative">
                    <select
                      id="e10-bairro"
                      ref={refs.bairro}
                      name="bairro"
                      value={entrega.bairro}
                      disabled={estadoBairros !== 'pronto'}
                      aria-invalid={erros.bairro ? true : undefined}
                      aria-describedby={erros.bairro ? 'e10-bairro-erro' : undefined}
                      onChange={(e) => mudar('bairro', e.target.value)}
                      className={`h-12 w-full appearance-none rounded-controle border-[1.5px] bg-loja-cartao pr-10 pl-3.5 text-base outline-none focus:border-loja-verde-botao focus:shadow-[0_0_0_3px_rgb(52_146_94/0.15)] tablet:text-[15px] ${
                        erros.bairro ? 'border-loja-erro' : 'border-loja-linha'
                      }`}
                    >
                      <option value="">{estadoBairros === 'carregando' ? 'Carregando bairros…' : 'Selecione o bairro'}</option>
                      {bairros.map((b) => (
                        <option key={b.nome} value={b.nome}>
                          {b.nome} · {reais(b.taxa)}
                        </option>
                      ))}
                    </select>
                    <Icone nome="seta-baixo" tamanho={18} className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-loja-secundario" />
                  </div>
                  <Mensagem id="e10-bairro-erro">{erros.bairro}</Mensagem>
                  {estadoBairros === 'erro' && (
                    <p role="alert" className="text-[13px] text-loja-erro">
                      Não conseguimos carregar os bairros.{' '}
                      <button type="button" onClick={tentarDeNovo} className="font-semibold underline">
                        Tentar de novo
                      </button>
                    </p>
                  )}
                </div>
                <CampoLoja ref={refs.rua} className="col-span-2" rotulo="Rua" name="rua" autoComplete="address-line1" value={entrega.rua} erro={erros.rua} onChange={(e) => mudar('rua', e.target.value)} />
                <CampoLoja ref={refs.numero} rotulo="Número" name="numero" inputMode="numeric" autoComplete="off" value={entrega.numero} erro={erros.numero} onChange={(e) => mudar('numero', e.target.value)} />
                <CampoLoja rotulo="Complemento" name="complemento" autoComplete="address-line2" placeholder="Apto, bloco" value={entrega.complemento} onChange={(e) => mudar('complemento', e.target.value)} />
                <CampoLoja className="col-span-2" rotulo="Ponto de referência" name="referencia" placeholder="Opcional" value={entrega.referencia} onChange={(e) => mudar('referencia', e.target.value)} />
                <p className="text-[13px] leading-5 text-loja-secundario col-span-2">
                  A taxa do bairro entra no total. Entrega em {loja.prazoEntrega}, dentro do horário da loja. Seu bairro não está na lista?{' '}
                  <a href={whatsBairro} target="_blank" rel="noopener noreferrer" className="font-semibold text-loja-verde-escuro underline">
                    Pergunte à loja pelo WhatsApp
                  </a>
                </p>
              </div>
            )}

            {celular ? (
              <div className="mt-5 flex items-center justify-between gap-4 border-t border-loja-linha pt-4">
                <div>
                  <p className="text-xs text-loja-apagado">Total no Pix{taxa ? ` · entrega ${reais(taxa)}` : ''}</p>
                  <p className="text-2xl font-semibold">{reais(totais.totalPix)}</p>
                </div>
                <BotaoLoja type="submit" variante="verde" tamanho="medio" className="min-w-36">
                  Continuar
                </BotaoLoja>
              </div>
            ) : (
              <BotaoLoja type="submit" variante="verde" tamanho="medio" className="mt-5 min-w-42">
                Continuar
              </BotaoLoja>
            )}
          </form>

          <div className="mt-4">
            <EtapaFechada titulo="3. Pagamento" />
          </div>
        </div>

        {!celular && (
          <div className="tablet:sticky tablet:top-[calc(var(--loja-topo,0px)+16px)] tablet:self-start">
            <ResumoLateral {...resumo} />
          </div>
        )}
      </div>
    </div>
  )
}
