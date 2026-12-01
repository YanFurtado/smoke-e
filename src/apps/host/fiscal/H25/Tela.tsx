// H25 · Fiscal (/host/fiscal): o que a NFC-e precisa, separado por loja (FS-01, FS-02, FS-07).
// Certificado A1 e CSC só entram (Edge Function fiscal-segredos, cifrados no nfe-service) e nunca voltam
// para a tela; ambiente travado em homologação até o contador liberar; série por terminal (P8);
// opção IBS/CBS (P2); tabela de cClassTrib; contingência; inutilização; regras P5 (provisórias).

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSessao } from '@/lib/sessao'
import { Abas, Aviso, Botao, Campo, CampoSelecao, Janela, Opcao, Situacao, cx, useTamanho, useTeclas } from '@/ui'
import * as dados from './dados'
import { versaoTabelas, type VersaoTabelas } from './stub-rpc'
import {
  REGRAS_P5,
  diasRestantes,
  faltas,
  idCsc6,
  numeroNota,
  situacaoCertificado,
  tituloAguardando,
  validarCsc,
  validarInutilizacao,
  type ConfigFiscal,
  type ErrosInutilizar,
} from './regras'

const dataBr = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—')
const dataHoraCurta = (iso: string | null) => {
  if (!iso) return '—'
  const p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
  return p.replace(',', '')
}

export default function Tela() {
  const { sessao, temPermissao } = useSessao()
  const tamanho = useTamanho()
  const celular = tamanho === 'celular'
  const lojas = sessao?.lojas?.length ? sessao.lojas : sessao ? [sessao.loja] : []
  const [lojaId, setLojaId] = useState(sessao?.loja.id ?? '')
  const [config, setConfig] = useState<ConfigFiscal | null>(null)
  const [hoje, setHoje] = useState<string | null>(null)
  const [versao, setVersao] = useState<VersaoTabelas | null>(null)
  const [contingencia, setContingencia] = useState<dados.Contingencia>({ maisAntiga: null })
  const [ultimaInut, setUltimaInut] = useState<dados.UltimaInutilizacao | null>(null)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)

  // Edição
  const [ambiente, setAmbiente] = useState<1 | 2>(2)
  const [opcao, setOpcao] = useState<'dentro_das' | 'por_fora'>('dentro_das')
  const [cscId, setCscId] = useState('')
  const [csc, setCsc] = useState('')
  const [verCsc, setVerCsc] = useState(false)
  const [errosCsc, setErrosCsc] = useState<Record<'id' | 'codigo', string | undefined>>({ id: undefined, codigo: undefined })
  const [salvando, setSalvando] = useState(false)
  const [mensagem, setMensagem] = useState<{ tom: 'positivo' | 'erro'; texto: string } | null>(null)
  const [janelaCert, setJanelaCert] = useState(false)

  const carregar = useCallback(async () => {
    if (!lojaId) return
    setErroCarga(null)
    try {
      const c = await dados.carregarConfig(lojaId)
      setConfig(c)
      setAmbiente(c.ambiente)
      setOpcao(c.ibscbsOpcao)
      setCscId(c.cscId ?? '')
      setCsc('')
      setErrosCsc({ id: undefined, codigo: undefined })
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Não foi possível ler a configuração fiscal')
      return
    }
    dados.hojeNoServidor().then(setHoje).catch(() => setHoje(null))
    versaoTabelas().then(setVersao).catch(() => setVersao(null))
    dados.contingenciaMaisAntiga(lojaId).then(setContingencia).catch(() => undefined)
    dados.ultimaInutilizacao(lojaId).then(setUltimaInut).catch(() => undefined)
  }, [lojaId])

  useEffect(() => {
    setConfig(null)
    setMensagem(null)
    void carregar()
  }, [carregar, tentativa])

  const producaoLiberada = !!config?.producaoLiberadaEm
  const mudou = !!config && (ambiente !== config.ambiente || opcao !== config.ibscbsOpcao || csc.trim() !== '' || (cscId.trim() !== '' && cscId.trim() !== (config.cscId ?? '')))

  const salvar = async () => {
    if (!config || salvando) return
    setMensagem(null)
    const novoCsc = csc.trim() !== '' || (cscId.trim() !== '' && cscId.trim() !== (config.cscId ?? ''))
    if (novoCsc) {
      const e = validarCsc(cscId, csc)
      setErrosCsc(e)
      if (e.id || e.codigo) return
    }
    if (ambiente === 1 && !producaoLiberada) {
      setMensagem({ tom: 'erro', texto: 'Produção só depois que o contador aprovar o roteiro fiscal' })
      return
    }
    setSalvando(true)
    try {
      if (ambiente !== config.ambiente || opcao !== config.ibscbsOpcao) await dados.salvarConfig(config.lojaId, { ambiente, ibscbs_opcao: opcao })
      if (novoCsc) await dados.enviarCsc(config.lojaId, idCsc6(cscId), csc.trim())
      setMensagem({ tom: 'positivo', texto: 'Alterações salvas' })
      await carregar()
    } catch (e) {
      setMensagem({ tom: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível salvar' })
    } finally {
      setSalvando(false)
    }
  }

  useTeclas({ Enter: () => void salvar() })

  const lojaAtual = lojas.find((l) => l.id === lojaId)
  const falta = config ? faltas(config) : []
  const sitCert = config ? situacaoCertificado(config, hoje) : 'ausente'

  const botaoSalvar = (
    <Botao variante="principal" icone="ok" tecla={celular ? undefined : 'Enter'} larguraTotal={celular} onClick={() => void salvar()} disabled={!config || salvando || !mudou}>
      {salvando ? 'Salvando' : 'Salvar alterações'}
    </Botao>
  )

  return (
    <div className="flex flex-col gap-5 pb-[88px] tablet:pb-0" data-testid="h25">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-pagina-celular font-normal text-tinta tablet:text-pagina">Fiscal</h1>
          <p className="text-celula text-secundario">{celular ? 'Configuração separada por loja' : 'O que a NFC-e precisa, separado por loja'}</p>
        </div>
        {!celular && botaoSalvar}
      </div>

      {lojas.length > 1 && (
        <Abas
          rotulo="Loja"
          itens={lojas.map((l) => ({ id: l.id, rotulo: celular ? `Loja ${l.sigla} · ${l.uf}` : `Loja ${l.sigla} · ${l.cidade ?? ''}-${l.uf}` }))}
          ativa={lojaId}
          aoMudar={setLojaId}
          className="self-start"
        />
      )}

      {erroCarga && (
        <Aviso tom="erro" titulo="Não foi possível ler a configuração fiscal" acao={<Botao tamanho="compacto" onClick={() => setTentativa((n) => n + 1)}>Tentar de novo</Botao>}>
          {erroCarga}
        </Aviso>
      )}
      {mensagem && <Aviso tom={mensagem.tom} titulo={mensagem.texto} />}
      {config && falta.length > 0 && (
        <Aviso tom="aviso" titulo={tituloAguardando(falta)}>
          A NFC-e da loja {lojaAtual?.sigla} só é emitida depois que o {falta.join(' e o ')} for cadastrado. Enquanto isso, o Cupom fiscal fica em homologação.
        </Aviso>
      )}

      {config && config.aguardandoAutorizacao > 0 && (
        <Aviso tom="erro" titulo={config.aguardandoAutorizacao === 1 ? '1 NFC-e aguardando autorização' : `${config.aguardandoAutorizacao} NFC-e aguardando autorização`}>
          Rejeitada pela SEFAZ ou sem resposta. O caixa não fecha enquanto ela não for emitida de novo ou abandonada (Rejeição da SEFAZ, no Cupom fiscal).
        </Aviso>
      )}
      {!config && !erroCarga && <p className="text-celula text-apagado">Carregando…</p>}

      {config && (
        <div className={cx('grid gap-4', !celular && 'grid-cols-2 items-start')}>
          <div className="flex min-w-0 flex-col gap-4">
            {/* Certificado A1 */}
            <Cartao titulo="Certificado A1" situacao={
              sitCert === 'ausente' ? <Situacao tom="aviso">Aguardando</Situacao>
              : sitCert === 'vencido' ? <Situacao tom="erro">Vencido</Situacao>
              : sitCert === 'vencendo' ? <Situacao tom="aviso">Vence logo</Situacao>
              : <Situacao>Válido</Situacao>
            }>
              <dl className="flex flex-col gap-2 text-celula">
                <Linha rotulo="Titular" valor={config.certificadoTitular ?? '—'} />
                <Linha rotulo="Validade" valor={dataBr(config.certificadoValidade)} />
                <Linha rotulo="Dias restantes" valor={config.certificadoValidade && hoje ? String(diasRestantes(config.certificadoValidade, hoje)) : '—'} />
              </dl>
              <Botao className="mt-4 self-start" icone="upload" onClick={() => setJanelaCert(true)}>
                {config.temCertificado ? 'Trocar certificado' : 'Enviar certificado'}
              </Botao>
            </Cartao>

            {/* CSC */}
            <Cartao titulo="CSC da loja" situacao={config.temCsc ? <Situacao>Cadastrado</Situacao> : <Situacao tom="aviso">Aguardando</Situacao>}>
              <div className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-3">
                <Campo rotulo="Id do CSC" mono inputMode="numeric" maxLength={6} value={cscId} erro={errosCsc.id} onChange={(e) => setCscId(e.target.value.replace(/\D/g, ''))} />
                <Campo
                  rotulo="Código (CSC)"
                  mono
                  autoComplete="off"
                  type={verCsc ? 'text' : 'password'}
                  placeholder={config.temCsc ? '•••• •••• •••• •••• ••••' : 'Do portal da SEFAZ'}
                  value={csc}
                  erro={errosCsc.codigo}
                  onChange={(e) => setCsc(e.target.value)}
                  sufixo={
                    <button type="button" aria-label={verCsc ? 'Esconder o código digitado' : 'Mostrar o código digitado'} onClick={() => setVerCsc((v) => !v)} className="text-apagado hover:text-tinta">
                      {verCsc ? 'Esconder' : 'Ver'}
                    </button>
                  }
                />
              </div>
              <p className="mt-2 text-meta text-apagado">
                {config.temCsc ? 'O código salvo não aparece de novo. Digite um novo só para trocar.' : 'O código vai cifrado e não aparece de novo.'}
              </p>
            </Cartao>

            {/* Ambiente */}
            <Cartao titulo="Ambiente da SEFAZ">
              <div role="radiogroup" aria-label="Ambiente da SEFAZ" className="flex flex-wrap gap-6">
                <Opcao name="ambiente" rotulo="Homologação" checked={ambiente === 2} onChange={() => setAmbiente(2)} />
                <Opcao name="ambiente" rotulo="Produção" checked={ambiente === 1} disabled={!producaoLiberada} onChange={() => setAmbiente(1)} />
              </div>
              {!producaoLiberada && <p className="mt-2 text-meta text-apagado">Produção é liberada depois que o contador aprovar o roteiro fiscal.</p>}
              {producaoLiberada && (
                <p className="mt-2 text-meta text-apagado">
                  Produção liberada em {dataBr(config.producaoLiberadaEm!.slice(0, 10))}{config.producaoLiberadaPor ? ` por ${config.producaoLiberadaPor}` : ''}
                </p>
              )}
            </Cartao>

            {!celular && <CartaoContingencia config={config} contingencia={contingencia} />}
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <Series config={config} celular={celular} />
            <RegimeIbsCbs opcao={opcao} aoMudar={setOpcao} versao={versao} lojaId={config.lojaId} />
            {celular && <CartaoContingencia config={config} contingencia={contingencia} />}
            <Inutilizacao config={config} ultima={ultimaInut} podeInutilizar={temPermissao('fiscal.inutilizar')} aoInutilizar={carregar} />
            <RegrasP5 />
          </div>
        </div>
      )}

      {celular && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-linha bg-cartao px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">{botaoSalvar}</div>
      )}

      {config && (
        <JanelaCertificado
          aberta={janelaCert}
          lojaId={config.lojaId}
          sigla={lojaAtual?.sigla ?? ''}
          aoFechar={() => setJanelaCert(false)}
          aoEnviar={async () => {
            setJanelaCert(false)
            setMensagem({ tom: 'positivo', texto: 'Certificado enviado' })
            await carregar()
          }}
        />
      )}
    </div>
  )
}

function Cartao({ titulo, situacao, children }: { titulo: string; situacao?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={titulo} className="flex flex-col rounded-cartao border border-linha bg-cartao p-5">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-destaque font-normal text-tinta">{titulo}</h2>
        {situacao}
      </header>
      {children}
    </section>
  )
}

function Linha({ rotulo, valor, mono }: { rotulo: string; valor: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-secundario">{rotulo}</dt>
      <dd className={cx('min-w-0 truncate text-right text-tinta', mono && 'font-mono')}>{valor}</dd>
    </div>
  )
}

function CartaoContingencia({ config, contingencia }: { config: ConfigFiscal; contingencia: dados.Contingencia }) {
  const n = config.contingenciasPendentes
  const maisAntiga = n > 0 ? contingencia.maisAntiga : null
  // A SEFAZ dá 24 h a partir da emissão em contingência para transmitir.
  const prazo = maisAntiga ? new Date(new Date(maisAntiga).getTime() + 24 * 3_600_000).toISOString() : null
  return (
    <Cartao titulo="Contingência" situacao={n ? <Situacao tom="aviso">{n === 1 ? '1 pendente' : `${n} pendentes`}</Situacao> : <Situacao>Nada pendente</Situacao>}>
      <dl className="flex flex-col gap-2 text-celula">
        <Linha rotulo="Notas pendentes de transmissão" valor={String(n)} mono />
        <Linha rotulo="Mais antiga" valor={dataHoraCurta(maisAntiga)} mono />
        <Linha rotulo="Prazo para transmitir" valor={dataHoraCurta(prazo)} mono />
      </dl>
      {/* FS-06 (Onda 2): a transmissão automática é do pg_cron; este botão força a fila. */}
      <Botao className="mt-4 self-start" icone="upload" disabled title="Transmissão da contingência: próxima onda (FS-06)">
        Transmitir agora
      </Botao>
    </Cartao>
  )
}

function Series({ config, celular }: { config: ConfigFiscal; celular: boolean }) {
  return (
    <section aria-label="Séries da NFC-e por terminal" className="flex flex-col gap-3">
      <h2 className="text-destaque font-normal text-tinta">Séries da NFC-e por terminal</h2>
      <div className="rounded-cartao border border-linha bg-cartao px-4">
        {config.series.length === 0 && <p className="py-4 text-celula text-apagado">Nenhum terminal cadastrado na loja</p>}
        {celular ? (
          <ul>
            {config.series.map((s, i) => (
              <li key={s.serie} className={cx('flex items-end justify-between py-3', i > 0 && 'border-t border-linha')}>
                <div>
                  <p className="text-corpo text-tinta">{s.terminal} · série {s.serie}</p>
                  <p className="text-meta text-secundario">Próximo número {(s.ultimo + 1).toLocaleString('pt-BR')}</p>
                </div>
                <Situacao>Em uso</Situacao>
              </li>
            ))}
          </ul>
        ) : (
          config.series.length > 0 && (
            <table className="w-full text-celula">
              <thead>
                <tr className="text-left text-meta text-secundario">
                  <th className="py-3 font-normal">Terminal</th>
                  <th className="py-3 text-right font-normal">Série</th>
                  <th className="py-3 text-right font-normal">Próximo número</th>
                  <th className="py-3 pl-4 font-normal">Situação</th>
                </tr>
              </thead>
              <tbody>
                {config.series.map((s) => (
                  <tr key={s.serie} className="border-t border-linha">
                    <td className="py-3 text-tinta">{s.terminal}</td>
                    <td className="py-3 text-right font-mono text-tinta">{s.serie}</td>
                    <td className="py-3 text-right font-mono text-tinta">{numeroNota(s.ultimo + 1)}</td>
                    <td className="py-3 pl-4"><Situacao>Em uso</Situacao></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
      </div>
    </section>
  )
}

function RegimeIbsCbs({ opcao, aoMudar, versao, lojaId }: { opcao: 'dentro_das' | 'por_fora'; aoMudar: (o: 'dentro_das' | 'por_fora') => void; versao: VersaoTabelas | null; lojaId: string }) {
  const [atualizando, setAtualizando] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const atualizar = async () => {
    setAtualizando(true)
    setMsg(null)
    try {
      const r = await dados.atualizarTabelas(lojaId)
      setMsg(`Tabela atualizada: versão ${r.versao}`)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Não foi possível atualizar')
    } finally {
      setAtualizando(false)
    }
  }
  return (
    <Cartao titulo="Regime e IBS/CBS">
      <CampoSelecao rotulo="Regime tributário" value="simples_nacional" disabled ajuda="Muda em HOST › Empresa">
        <option value="simples_nacional">Simples Nacional</option>
      </CampoSelecao>
      <fieldset className="mt-4 flex flex-col gap-3">
        <legend className="mb-2 text-celula text-secundario">Recolhimento do IBS e da CBS</legend>
        <Opcao name="ibscbs" rotulo="Dentro do Simples Nacional" checked={opcao === 'dentro_das'} onChange={() => aoMudar('dentro_das')} />
        <Opcao name="ibscbs" rotulo="Por fora, no regime regular" checked={opcao === 'por_fora'} onChange={() => aoMudar('por_fora')} />
      </fieldset>
      <p className="mt-2 text-meta text-apagado">Na NFC-e a partir de 01/03/2027. A escolha é do contador.</p>
      <div className="mt-4 border-t border-linha pt-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-corpo text-tinta">Tabela de cClassTrib</p>
          {versao ? <Situacao>Atualizada</Situacao> : <Situacao tom="apagado">Não sincronizada</Situacao>}
        </div>
        <p className="text-meta text-secundario">
          {versao ? `Versão da tabela ${versao.versao} · ${dataBr(versao.dataVersao ?? versao.sincronizadoEm.slice(0, 10))}` : 'Tabela ainda não sincronizada com a calculadora da Receita'}
        </p>
        <Botao className="mt-3" onClick={() => void atualizar()} disabled={atualizando}>
          {atualizando ? 'Atualizando' : 'Atualizar tabela'}
        </Botao>
        {msg && <p className="mt-2 text-meta text-secundario" role="status">{msg}</p>}
      </div>
    </Cartao>
  )
}

function Inutilizacao({ config, ultima, podeInutilizar, aoInutilizar }: { config: ConfigFiscal; ultima: dados.UltimaInutilizacao | null; podeInutilizar: boolean; aoInutilizar: () => Promise<void> }) {
  const [v, setV] = useState({ serie: '', de: '', ate: '', justificativa: '' })
  const [erros, setErros] = useState<ErrosInutilizar>({})
  const [enviando, setEnviando] = useState(false)
  const [msg, setMsg] = useState<{ tom: 'positivo' | 'erro'; texto: string } | null>(null)
  const enviar = async () => {
    const e = validarInutilizacao(v, config.series)
    setErros(e)
    if (Object.keys(e).length) return
    setEnviando(true)
    setMsg(null)
    try {
      const r = await dados.inutilizar(config.lojaId, {
        serie: Number(v.serie), numero_inicial: Number(v.de.replace(/\D/g, '')), numero_final: Number(v.ate.replace(/\D/g, '')), justificativa: v.justificativa.trim(),
      })
      setMsg({ tom: r.inutilizada ? 'positivo' : 'erro', texto: r.inutilizada ? 'Numeração inutilizada' : r.motivo })
      if (r.inutilizada) {
        setV({ serie: '', de: '', ate: '', justificativa: '' })
        await aoInutilizar()
      }
    } catch (x) {
      setMsg({ tom: 'erro', texto: x instanceof Error ? x.message : 'Não foi possível inutilizar' })
    } finally {
      setEnviando(false)
    }
  }
  const campo = (k: keyof typeof v) => ({ value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.value })) })
  return (
    <Cartao titulo="Inutilização de numeração">
      <div className="grid grid-cols-3 gap-3">
        <Campo rotulo="Série" mono inputMode="numeric" erro={erros.serie} {...campo('serie')} />
        <Campo rotulo="Do número" mono inputMode="numeric" erro={erros.de} {...campo('de')} />
        <Campo rotulo="Até o número" mono inputMode="numeric" erro={erros.ate} {...campo('ate')} />
      </div>
      <Campo className="mt-3" rotulo="Justificativa" erro={erros.justificativa} {...campo('justificativa')} />
      {msg && <p className={cx('mt-2 text-meta', msg.tom === 'erro' ? 'text-erro' : 'text-positivo')} role="status">{msg.texto}</p>}
      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-meta text-apagado">{ultima ? `Última: série ${ultima.serie}, nº ${ultima.numero} · ${dataBr(ultima.criadoEm.slice(0, 10))}` : 'Nenhuma inutilização'}</p>
        <Botao onClick={() => void enviar()} disabled={!podeInutilizar || enviando} title={podeInutilizar ? undefined : 'Só o administrador inutiliza numeração'}>
          {enviando ? 'Enviando' : 'Inutilizar'}
        </Botao>
      </div>
    </Cartao>
  )
}

function RegrasP5() {
  return (
    <Cartao titulo="Tributação dos produtos" situacao={<Situacao tom="aviso">Aguardando o contador</Situacao>}>
      <p className="mb-3 text-meta text-secundario">O cadastro sugere pela categoria e não salva NCM 2402 ou 2403 sem CEST. Cada produto pode ser ajustado no HOST › Estoque.</p>
      <ul className="flex flex-col">
        {REGRAS_P5.map((r, i) => (
          <li key={r.ncm} className={cx('flex flex-col gap-1 py-2 text-celula', i > 0 && 'border-t border-linha')}>
            <span className="text-tinta">{r.produtos}</span>
            <span className="font-mono text-meta text-secundario">
              NCM {r.ncm} · CSOSN {r.csosn} · CFOP {r.cfop} · CEST {r.cest.toLowerCase()}
            </span>
          </li>
        ))}
      </ul>
    </Cartao>
  )
}

function JanelaCertificado({ aberta, lojaId, sigla, aoFechar, aoEnviar }: { aberta: boolean; lojaId: string; sigla: string; aoFechar: () => void; aoEnviar: () => Promise<void> }) {
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!aberta) {
      setArquivo(null)
      setSenha('')
      setErro(null)
    }
  }, [aberta])
  const enviar = async () => {
    if (!arquivo) return setErro('Escolha o arquivo .pfx do certificado')
    if (!/\.(pfx|p12)$/i.test(arquivo.name)) return setErro('O certificado A1 é um arquivo .pfx ou .p12')
    if (arquivo.size > 64 * 1024) return setErro('Arquivo grande demais para um certificado A1')
    if (!senha) return setErro('Digite a senha do certificado')
    setEnviando(true)
    setErro(null)
    try {
      await dados.enviarCertificado(lojaId, arquivo, senha)
      setSenha('')
      await aoEnviar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar o certificado')
    } finally {
      setEnviando(false)
    }
  }
  return (
    <Janela
      aberta={aberta}
      titulo={`Certificado A1 · Loja ${sigla}`}
      aoFechar={aoFechar}
      largura={480}
      rodape={
        <>
          <Botao tecla="Esc" onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="principal" icone="upload" onClick={() => void enviar()} disabled={enviando}>{enviando ? 'Enviando' : 'Enviar'}</Botao>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <input ref={entrada} type="file" accept=".pfx,.p12,application/x-pkcs12" aria-label="Arquivo do certificado" className="text-celula" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
        <Campo rotulo="Senha do certificado" type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} />
        <p className="text-meta text-apagado">O arquivo vai para uma pasta privada e a senha vai cifrada. Nenhum dos dois aparece de novo nem chega ao caixa.</p>
        {erro && <p className="text-meta text-erro" role="alert">{erro}</p>}
      </div>
    </Janela>
  )
}
