// H22 Integrações (RT-05): seis cartões com a situação e as opções de cada integração; Configurar abre as opções
// e a situação do cartão muda ao salvar. Abaixo, o que falta de terceiros (certificado, credenciais, homologação).
// Nenhum segredo é pedido nem guardado aqui: o banco guarda só as opções, e o resto entra no servidor.
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { autorizacaoCancelada, fonteAutorizacaoReal, useAutorizacao, useSessao } from '@/lib/sessao'
import { Aviso, Botao, Icone, Situacao } from '@/ui'
import { fonteH22, type DadosH22 } from './fonte'
import { JanelaConfigurar } from './JanelaConfigurar'
import { CARTOES, linhasDoCartao, PENDENCIAS_TERCEIROS, TEXTO_SITUACAO, TOM_SITUACAO, type Config, type DefinicaoCartao, type Integracao } from './regras'

const ACAO = 'integracoes.editar'

export default function TelaIntegracoes() {
  const { sessao } = useSessao()
  const lojaId = sessao?.loja.id ?? ''
  const [dados, setDados] = useState<DadosH22 | null>(null)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [aberto, setAberto] = useState<DefinicaoCartao | null>(null)
  const [mensagem, setMensagem] = useState<{ tom: 'positivo' | 'erro'; titulo: string; texto?: string } | null>(null)
  const aut = useAutorizacao({ fonte: () => fonteH22().autorizacao ?? fonteAutorizacaoReal, lojaId })

  const carregar = useCallback(async () => {
    if (!lojaId) return
    try {
      setErroCarga(null)
      setDados(await fonteH22().carregar(lojaId))
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Erro no servidor')
    }
  }, [lojaId])

  useEffect(() => {
    setDados(null)
    void carregar()
  }, [carregar])

  const integracaoDe = (c: DefinicaoCartao): Integracao =>
    dados?.integracoes.find((i) => i.tipo === c.tipo) ?? { tipo: c.tipo, situacao: c.tipo === 'mde' ? 'aguardando' : 'nao_configurada', configuracao: {} }

  async function salvar(c: DefinicaoCartao, config: Config): Promise<string | void> {
    try {
      await aut.executar(ACAO, `Configurar ${c.titulo}`, (t) => fonteH22().salvar(lojaId, c.tipo, config, t))
    } catch (e) {
      if (autorizacaoCancelada(e)) return
      return e instanceof Error ? e.message : 'Erro no servidor'
    }
    setAberto(null)
    await carregar()
    setMensagem({ tom: 'positivo', titulo: Object.keys(config).length ? `${c.titulo}: configurada` : `${c.titulo}: configuração removida` })
  }

  const cabecalho = (
    <div>
      <h1 className="text-pagina-celular font-medium tablet:text-pagina">Integrações</h1>
      <p className="mt-1 text-celula text-secundario">Configurar abre as opções e atualiza a situação do cartão</p>
    </div>
  )

  if (!dados) {
    return (
      <div className="flex flex-col gap-5">
        {cabecalho}
        {erroCarga ? (
          <Aviso tom="erro" titulo="Não foi possível carregar as integrações" acao={<Botao tamanho="compacto" onClick={() => void carregar()}>Tentar de novo</Botao>}>
            {erroCarga}
          </Aviso>
        ) : (
          <p className="text-celula text-apagado" aria-busy="true">
            Carregando
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {cabecalho}
      {mensagem && (
        <Aviso tom={mensagem.tom} titulo={mensagem.titulo} acao={<Botao tamanho="compacto" variante="fantasma" onClick={() => setMensagem(null)}>Fechar</Botao>}>
          {mensagem.texto}
        </Aviso>
      )}

      <div className="grid gap-4 tablet:grid-cols-2 computador:grid-cols-3">
        {CARTOES.map((c) => {
          const i = integracaoDe(c)
          const linhas = linhasDoCartao(i, dados.contas, dados.ultimaCopia, dados.agora)
          return (
            <article key={c.tipo} aria-label={c.titulo} className="flex min-w-0 flex-col gap-4 rounded-cartao border border-linha bg-cartao px-5 py-4">
              <header className="flex items-start gap-3">
                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-controle bg-campo text-secundario">
                  <Icone nome={c.icone} />
                </span>
                <div className="min-w-0">
                  <h2 className="text-destaque">{c.titulo}</h2>
                  <Situacao tom={TOM_SITUACAO[i.situacao]}>{TEXTO_SITUACAO[i.situacao]}</Situacao>
                </div>
              </header>
              <dl className="flex flex-col gap-2 text-celula">
                {c.aguarda && <p className="text-secundario">{c.aguarda}</p>}
                {linhas.map((l) => (
                  <div key={l.rotulo} className="flex items-baseline justify-between gap-4">
                    <dt className="text-secundario">{l.rotulo}</dt>
                    <dd className={l.apagado ? 'min-w-0 text-right text-apagado' : 'min-w-0 break-all text-right'}>{l.valor}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-auto pt-2">
                <Botao disabled={!!c.aguarda} onClick={() => setAberto(c)} aria-label={`Configurar ${c.titulo}`} title={c.aguarda ? 'Aguarda a integração fiscal' : undefined}>
                  Configurar
                </Botao>
              </div>
            </article>
          )
        })}
      </div>

      <section aria-labelledby="falta-terceiros" className="flex flex-col gap-3 rounded-cartao border border-linha bg-cartao px-5 py-4">
        <div>
          <h2 id="falta-terceiros" className="text-destaque">
            O que falta de terceiros
          </h2>
          <p className="mt-1 text-celula text-secundario">Certificados, senhas e chaves de API não são digitados nem guardados nesta tela: entram no servidor, por quem instala</p>
        </div>
        <ul className="flex flex-col divide-y divide-linha">
          {PENDENCIAS_TERCEIROS.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 tablet:grid tablet:grid-cols-[220px_minmax(0,1fr)] tablet:gap-x-6">
              <div className="flex flex-col gap-0.5">
                <span className="text-corpo font-medium">{p.titulo}</span>
                <Situacao tom="apagado">Aguarda: {p.quem}</Situacao>
              </div>
              <div className="flex min-w-0 flex-col gap-1 text-celula">
                <p>
                  <span className="text-secundario">Falta: </span>
                  {p.falta}
                </p>
                <p className="text-secundario">
                  Onde entra: <span className="text-tinta">{p.onde}</span>
                </p>
                {p.tela && (
                  <Link to={`/host/${p.tela.caminho}`} className="w-fit text-app underline underline-offset-2">
                    {p.tela.rotulo}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {aberto && <JanelaConfigurar cartao={aberto} integracao={integracaoDe(aberto)} contas={dados.contas} aoSalvar={(cfg) => salvar(aberto, cfg)} aoFechar={() => setAberto(null)} />}
      {aut.janela}
    </div>
  )
}
