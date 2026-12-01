/*
  E09 · Checkout · dados (/loja/<sigla>/checkout).
  Nome, WhatsApp e data de nascimento, sem cadastro nem senha. Valida como o servidor (loja_criar_pedido):
  nome e sobrenome, WhatsApp com DDD, 18 anos ou mais. "Continuar" grava o rascunho do pedido (rascunho.ts)
  e abre a E10 (entrega). Resumo ao lado (computador e tablet) ou recolhido no alto (celular).
  Esc volta para a loja (o rascunho fica guardado).
*/
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icone, useTamanho, useTeclas } from '@/ui'
import { reais } from '@/ui/formato'
import { BotaoLoja, CampoLoja, TituloPincel, classesBotaoLoja } from '@/ui/loja'
import { caminhoLoja } from '@/apps/loja/_moldura/caminhos'
import { useLojaAtual } from '@/apps/loja/_moldura/contexto'
import { caminhoCheckout } from './caminhos'
import { useItensDoResumo } from './itens'
import { gravarRascunho, lerClienteSalvo, lerRascunho, novoRascunho, type RascunhoPedido } from './rascunho'
import { ResumoLateral, ResumoRecolhido } from './Resumo'
import { calcularTotais } from './totais'
import { dataISO, limparNome, mascararData, mascararWhatsApp, validarCliente, type DadosCliente, type ErrosCliente } from './validacao'

const ETAPAS = ['Seus dados', 'Entrega', 'Pagamento'] as const

function Etapas({ atual }: { atual: number }) {
  return (
    <ol aria-label="Etapas do pedido" className="mt-3 flex items-center gap-1.5 whitespace-nowrap text-xs tablet:gap-3 tablet:text-sm">
      {ETAPAS.map((e, i) => {
        const n = i + 1
        const on = n === atual
        return (
          <li key={e} className="flex items-center gap-1.5 tablet:gap-3" aria-current={on ? 'step' : undefined}>
            {i > 0 && <span aria-hidden className="h-px w-3 bg-loja-linha-forte tablet:w-8" />}
            <span
              className={`grid size-6 place-items-center rounded-full text-xs font-semibold ${on ? 'bg-loja-verde-botao text-white' : 'bg-loja-campo text-loja-secundario'}`}
            >
              {n}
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

function inicial(r: RascunhoPedido | null): DadosCliente {
  if (r?.cliente) return { nome: r.cliente.nome, whatsapp: r.cliente.whatsapp, nascimento: r.cliente.nascimento }
  const salvo = lerClienteSalvo()
  return salvo ? { nome: salvo.nome, whatsapp: mascararWhatsApp(salvo.whatsapp), nascimento: salvo.nascimento } : { nome: '', whatsapp: '', nascimento: '' }
}

export default function CheckoutDados() {
  const { loja, sigla, carrinho, colaborador, painel, abrirPainel } = useLojaAtual()
  const navegar = useNavigate()
  const celular = useTamanho() === 'celular'
  const rascunho = useRef<RascunhoPedido>(lerRascunho(sigla) ?? novoRascunho(sigla))
  const [dados, setDados] = useState<DadosCliente>(() => inicial(rascunho.current))
  const [erros, setErros] = useState<ErrosCliente>({})
  const [tentou, setTentou] = useState(false)
  const refs = { nome: useRef<HTMLInputElement>(null), whatsapp: useRef<HTMLInputElement>(null), nascimento: useRef<HTMLInputElement>(null) }

  const { itens, estado } = useItensDoResumo(loja.codigo, carrinho.itens)
  const totais = useMemo(
    () =>
      calcularTotais(
        itens.map((i) => ({ produtoId: i.produtoId, preco: i.preco, quantidade: i.quantidade, promocao3por2: i.info?.promocao3por2 })),
        { promo3por2: loja.promo3por2, descontoPixPct: loja.descontoPixPct },
        { pix: true },
      ),
    [itens, loja.promo3por2, loja.descontoPixPct],
  )

  // guarda o que foi digitado: voltar para a loja e retomar não perde nada
  useEffect(() => {
    const r = rascunho.current
    const iso = dataISO(dados.nascimento)
    const valido = Object.keys(validarCliente(dados)).length === 0
    rascunho.current = gravarRascunho({
      ...r,
      cliente: { nome: limparNome(dados.nome), whatsapp: dados.whatsapp, nascimento: dados.nascimento, nascimentoISO: iso ?? '' },
      etapas: { ...r.etapas, dados: valido },
      colaborador: colaborador ? { id: colaborador.id, nome: colaborador.nome } : null,
    })
  }, [dados, colaborador])

  useTeclas({ Esc: () => navegar(caminhoLoja.inicio(sigla)) }, { ativo: !painel })

  const mudar = (campo: keyof DadosCliente, valor: string) => {
    const novo = { ...dados, [campo]: valor }
    setDados(novo)
    if (tentou) setErros(validarCliente(novo))
  }

  const continuar = (e: FormEvent) => {
    e.preventDefault()
    setTentou(true)
    const encontrados = validarCliente(dados)
    setErros(encontrados)
    const primeiro = (['nome', 'whatsapp', 'nascimento'] as const).find((c) => encontrados[c])
    if (primeiro) {
      refs[primeiro].current?.focus()
      return
    }
    navegar(caminhoCheckout.entrega(sigla))
  }

  if (carrinho.itens.length === 0) {
    return (
      <div className="mx-auto max-w-[1264px] px-4 py-12 tablet:px-8 tablet:py-16" data-tela="E09">
        <TituloPincel como="h1" tamanho="pagina">
          Carrinho <em>vazio</em>
        </TituloPincel>
        <p className="mt-3 text-[15px] text-loja-secundario">Adicione produtos da loja {loja.codigo} para finalizar o pedido.</p>
        <Link to={caminhoLoja.inicio(sigla)} className={`${classesBotaoLoja({ variante: 'verde', tamanho: 'medio' })} mt-6`}>
          Ver produtos
        </Link>
      </div>
    )
  }

  const resumo = {
    codigoLoja: loja.codigo,
    itens,
    totais,
    descontoPixPct: loja.descontoPixPct,
    entrega: { rotulo: 'Retirada na loja', valor: 'Grátis' },
    semDados: estado === 'sem_dados',
    carregando: estado === 'carregando',
    colaborador: colaborador?.nome ?? null,
    editarCarrinho: () => abrirPainel('carrinho'),
  }

  return (
    <div className="mx-auto max-w-[1264px] px-4 pt-4 pb-12 tablet:px-8 tablet:pt-8" data-tela="E09">
      <nav aria-label="Você está em" className="text-[13px] text-loja-apagado">
        <Link to={caminhoLoja.inicio(sigla)} className="text-loja-secundario underline underline-offset-2 hover:text-loja-texto">
          Voltar para a loja
        </Link>
        <span aria-hidden className="mx-2">
          /
        </span>
        <span aria-current="page">Finalizar pedido</span>
      </nav>

      <div className="mt-4 grid gap-6 tablet:grid-cols-[minmax(0,1fr)_316px] tablet:gap-6 computador:grid-cols-[minmax(0,1fr)_380px] computador:gap-8">
        <div className="min-w-0">
          <TituloPincel como="h1" tamanho="pagina">
            Finalizar <em>pedido</em>
          </TituloPincel>
          <Etapas atual={1} />

          {celular && (
            <div className="mt-4">
              <ResumoRecolhido {...resumo} />
            </div>
          )}

          <form noValidate onSubmit={continuar} aria-labelledby="e09-titulo" className="mt-4 rounded-cartao border-[1.5px] border-loja-verde-botao bg-loja-cartao p-4 tablet:mt-6 tablet:p-6">
            <h2 id="e09-titulo" className="text-lg font-semibold tablet:text-xl">
              1. Seus dados
            </h2>
            <div className="mt-4 grid gap-4 tablet:grid-cols-2">
              <CampoLoja
                ref={refs.nome}
                className="tablet:col-span-2"
                rotulo="Nome completo"
                name="nome"
                autoComplete="name"
                value={dados.nome}
                erro={erros.nome}
                onChange={(e) => mudar('nome', e.target.value)}
              />
              <CampoLoja
                ref={refs.whatsapp}
                rotulo="WhatsApp"
                name="whatsapp"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                placeholder={`(${loja.whatsapp.slice(2, 4)}) 99999-9999`}
                value={dados.whatsapp}
                erro={erros.whatsapp}
                onChange={(e) => mudar('whatsapp', mascararWhatsApp(e.target.value))}
              />
              <CampoLoja
                ref={refs.nascimento}
                rotulo="Data de nascimento"
                name="nascimento"
                inputMode="numeric"
                autoComplete="bday"
                placeholder="dd/mm/aaaa"
                value={dados.nascimento}
                erro={erros.nascimento}
                onChange={(e) => mudar('nascimento', mascararData(e.target.value))}
              />
            </div>
            <p className="mt-4 flex gap-2.5 rounded-controle bg-loja-campo px-4 py-3 text-[13px] leading-5 text-loja-secundario">
              <Icone nome="dica" tamanho={16} className="mt-0.5 text-loja-verde-escuro" />
              Usamos a data de nascimento para confirmar a maioridade. O documento com foto é conferido na retirada ou na entrega
            </p>
            <p className="mt-3 text-xs text-loja-apagado">Sem cadastro e sem senha: a loja fala com você pelo WhatsApp.</p>

            {celular ? (
              <div className="mt-5 flex items-center justify-between gap-4 border-t border-loja-linha pt-4">
                <div>
                  <p className="text-xs text-loja-apagado">Total no Pix</p>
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

          <div className="mt-4 grid gap-4">
            <EtapaFechada titulo="2. Entrega ou retirada" />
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
