// H17 Formas de pagamento (RT-03). Lista com tipo, nome no caixa, maquininha ou conta, taxa, recebe em, troco,
// parcelamento e Ativa; Adicionar abre "Nova forma de pagamento". PRAZO e Crédito do cliente são fixas. Sem boleto
// e carnê. Grava por salvar_forma_pagamento (config.formas_pagamento; sem ela, senha do administrador).
import { useCallback, useEffect, useState } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { autorizacaoCancelada, fonteAutorizacaoReal, useAutorizacao, useSessao } from '@/lib/sessao'
import { Aviso, Botao, Chave, Situacao, Tabela, type ColunaTabela } from '@/ui'
import { fonteH17, type ContaH17, type FormaH17 } from './fonte'
import { JanelaForma } from './JanelaForma'
import { campoDoErro, dadosDe, rotuloTipo, textoConta, textoParcelamento, textoRecebe, textoTaxa, type ErrosForma, type FormForma } from './regras'

const ACAO = 'config.formas_pagamento'

const FIXAS: Record<string, { quando: string; quandoCurto: string; entra: string }> = {
  prazo: { quando: 'Só com a venda a prazo ligada em Regras do caixa', quandoCurto: 'Só com a venda a prazo ligada', entra: 'Contas a receber do cliente' },
  credito_cliente: { quando: 'Só quando o cliente identificado tem saldo', quandoCurto: 'Só quando o cliente tem saldo', entra: 'Abate o saldo do cliente' },
}

/** Data no fuso da loja (AAAA-MM-DD). */
function diaLoja(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

export default function TelaFormasPagamento() {
  const { sessao } = useSessao()
  const lojaId = sessao?.loja.id ?? ''
  const [formas, setFormas] = useState<FormaH17[] | null>(null)
  const [contas, setContas] = useState<ContaH17[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [janela, setJanela] = useState<{ id: string | null } | null>(null)
  const [novas, setNovas] = useState<Set<string>>(new Set())
  const [mensagem, setMensagem] = useState<{ tom: 'positivo' | 'erro'; titulo: string; texto?: string } | null>(null)
  const aut = useAutorizacao({ fonte: () => fonteH17().autorizacao ?? fonteAutorizacaoReal, lojaId })

  const carregar = useCallback(async () => {
    if (!lojaId) return
    try {
      const [f, c] = await Promise.all([fonteH17().formas(lojaId), fonteH17().contas(lojaId)])
      setFormas(f)
      setContas(c)
      setErro(null)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro no servidor')
    }
  }, [lojaId])

  useEffect(() => {
    setFormas(null)
    void carregar()
  }, [carregar])

  const hoje = sessao ? diaLoja(sessao.agoraServidor) : ''
  const ehNova = (f: FormaH17) => novas.has(f.id) || (!!hoje && diaLoja(f.criado_em) === hoje)

  async function salvar(f: FormForma, id: string | null): Promise<ErrosForma | void> {
    const dados = dadosDe(f)
    try {
      const rid = await aut.executar(ACAO, id ? `Alterar a forma ${dados.nome}` : `Nova forma de pagamento ${dados.nome}`, (tok) => fonteH17().salvar(id, lojaId, dados, tok))
      if (!id) setNovas((s) => new Set(s).add(rid))
      await carregar()
      setSel(rid)
      setJanela(null)
      setMensagem({ tom: 'positivo', titulo: id ? `${dados.nome} salva` : `${dados.nome} adicionada`, texto: 'Já aparece no F3 do DAV e da NFC-e e na baixa do Contas a receber' })
    } catch (e) {
      if (autorizacaoCancelada(e)) return
      const codigo = e instanceof ErroRpc ? e.codigo : 'erro'
      return { [campoDoErro(codigo)]: e instanceof Error ? e.message : 'Erro no servidor' }
    }
  }

  async function alternarAtiva(f: FormaH17, ativa: boolean) {
    setFormas((a) => a?.map((x) => (x.id === f.id ? { ...x, ativa } : x)) ?? a)
    try {
      await aut.executar(ACAO, `${ativa ? 'Mostrar' : 'Esconder'} ${f.nome} no caixa`, (tok) => fonteH17().salvar(f.id, lojaId, { ativa }, tok))
      setMensagem({ tom: 'positivo', titulo: ativa ? `${f.nome} aparece no caixa` : `${f.nome} não aparece mais no caixa` })
    } catch (e) {
      setFormas((a) => a?.map((x) => (x.id === f.id ? { ...x, ativa: !ativa } : x)) ?? a)
      if (!autorizacaoCancelada(e)) setMensagem({ tom: 'erro', titulo: 'Não foi possível mudar a forma', texto: e instanceof Error ? e.message : undefined })
    }
  }

  const comuns = formas?.filter((f) => !f.fixa) ?? []
  const fixas = formas?.filter((f) => f.fixa) ?? []

  const nomeCelula = (f: FormaH17) => (
    <span className="inline-flex min-w-0 items-baseline gap-2">
      <span className="truncate">{f.nome}</span>
      {ehNova(f) && <span className="shrink-0 text-meta text-apagado">Nova</span>}
    </span>
  )

  const colunas: ColunaTabela<FormaH17>[] = [
    { id: 'tipo', titulo: 'Tipo', celula: (f) => rotuloTipo(f.tipo), largura: '84px' },
    { id: 'nome', titulo: 'Nome no caixa', celula: nomeCelula, principal: true, largura: 'minmax(0,1.4fr)' },
    { id: 'conta', titulo: 'Maquininha ou conta', celula: (f) => textoConta(f, contas), largura: 'minmax(0,1.2fr)' },
    { id: 'taxa', titulo: 'Taxa', celula: (f) => textoTaxa(f.taxa_pct), alinhar: 'direita', mono: true, largura: '64px' },
    { id: 'recebe', titulo: 'Recebe em', celula: (f) => textoRecebe(f.recebe_em_dias), largura: '84px' },
    { id: 'troco', titulo: 'Troco', celula: (f) => (f.aceita_troco ? 'Sim' : 'Não'), largura: '56px', ocultarNoTablet: true },
    { id: 'parc', titulo: 'Parcelamento', celula: (f) => textoParcelamento(f), largura: '96px' },
    {
      id: 'ativa',
      titulo: 'Ativa',
      largura: '56px',
      celula: (f) => (
        <span onDoubleClick={(e) => e.stopPropagation()} className="inline-flex">
          <Chave ligada={f.ativa} aoMudar={(v) => void alternarAtiva(f, v)} rotulo={<span className="sr-only">{`Mostrar ${f.nome} no caixa`}</span>} className="computador:min-h-0! computador:py-0!" />
        </span>
      ),
    },
  ]

  const formaJanela = janela?.id ? (formas?.find((f) => f.id === janela.id) ?? null) : null

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
        <div>
          <h1 className="text-pagina-celular font-medium tablet:text-pagina">Formas de pagamento</h1>
          <p className="mt-1 text-celula text-secundario">
            <span className="tablet:hidden">No F3 do caixa e na baixa</span>
            <span className="max-tablet:hidden">Aparecem no F3 do DAV e da NFC-e e na baixa do Contas a receber</span>
          </p>
        </div>
        <Botao variante="principal" icone="mais" onClick={() => setJanela({ id: null })} className="max-tablet:w-full" disabled={!formas}>
          Adicionar
        </Botao>
      </div>

      {mensagem && (
        <Aviso tom={mensagem.tom} titulo={mensagem.titulo} acao={<Botao tamanho="compacto" variante="fantasma" onClick={() => setMensagem(null)}>Fechar</Botao>}>
          {mensagem.texto}
        </Aviso>
      )}
      {erro && (
        <Aviso tom="erro" titulo="Não foi possível carregar as formas" acao={<Botao tamanho="compacto" onClick={() => void carregar()}>Tentar de novo</Botao>}>
          {erro}
        </Aviso>
      )}

      {!formas ? (
        !erro && (
          <p className="text-celula text-apagado" aria-busy="true">
            Carregando
          </p>
        )
      ) : (
        <>
          <Tabela
            rotulo="Formas de pagamento"
            colunas={colunas}
            linhas={comuns}
            chave={(f) => f.id}
            selecionada={sel}
            aoSelecionar={(id) => setSel(id)}
            aoAbrir={(f) => setJanela({ id: f.id })}
            apagada={(f) => !f.ativa}
            vazio="Nenhuma forma cadastrada"
            cartao={(f) => ({
              titulo: nomeCelula(f),
              sub: `${textoConta(f, contas)} · ${textoTaxa(f.taxa_pct)}`,
              direitaSub: <Situacao tom={f.ativa ? 'positivo' : 'apagado'}>{f.ativa ? 'Ativa' : 'Inativa'}</Situacao>,
            })}
          />

          <section aria-labelledby="h17-fixas" className="flex flex-col gap-3">
            <h2 id="h17-fixas" className="text-destaque font-medium">
              Formas fixas do sistema
            </h2>
            <div role="table" aria-label="Formas fixas do sistema" className="overflow-hidden rounded-cartao border border-linha bg-cartao">
              <div role="row" className="grid h-9 grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] items-center gap-x-3 border-b border-linha px-4 max-tablet:hidden">
                <span role="columnheader" className="text-meta text-apagado">Forma</span>
                <span role="columnheader" className="text-meta text-apagado">Quando aparece no caixa</span>
                <span role="columnheader" className="text-meta text-apagado">Entra em</span>
              </div>
              <div className="px-4 max-tablet:px-4">
                {fixas.map((f, i) => {
                  const t = FIXAS[f.tipo]
                  return (
                    <div
                      role="row"
                      key={f.id}
                      className={`grid min-h-10 items-center gap-x-3 py-2 max-tablet:grid-cols-[minmax(0,1fr)_auto] tablet:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] ${i > 0 ? 'border-t border-linha' : ''}`}
                    >
                      <span role="cell" className="flex flex-col text-celula text-tinta max-tablet:text-corpo">
                        {f.nome}
                        <span className="text-meta text-apagado tablet:hidden">{t?.quandoCurto}</span>
                      </span>
                      <span role="cell" className="text-celula text-secundario max-tablet:hidden">{t?.quando}</span>
                      <span role="cell" className="text-celula text-secundario max-tablet:hidden">{t?.entra}</span>
                      <span role="cell" className="tablet:hidden">
                        <Situacao tom="apagado">Fixa</Situacao>
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
            <p className="text-meta text-apagado">Boleto e carnê não existem no sistema</p>
          </section>
        </>
      )}

      {janela && formas && (
        <JanelaForma
          forma={formaJanela}
          formas={formas}
          contas={contas}
          aoFechar={() => setJanela(null)}
          aoSalvar={(f) => salvar(f, janela.id)}
        />
      )}
      {aut.janela}
    </div>
  )
}
