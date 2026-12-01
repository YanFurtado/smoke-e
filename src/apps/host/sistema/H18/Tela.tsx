// H18 Configurações (RT-02): Empresa, Regras do caixa, Equipamentos e Cópia de segurança. Um só botão
// Salvar alterações grava todas as seções (salvar_empresa e salvar_configuracoes, só o que mudou); o erro aparece
// dentro da seção. Sem config.editar, o banco pede a senha do administrador.
import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { aplicarEquipamentosDaLoja, formatar } from '@/lib/dispositivos'
import { ErroRpc } from '@/lib/rpc'
import { autorizacaoCancelada, fonteAutorizacaoReal, useAutorizacao, useSessao, type UsoAutorizacao } from '@/lib/sessao'
import { Aviso, Botao, Campo, CampoSelecao, Chave, cx, Opcao, useTamanho, useTeclas } from '@/ui'
import { baixarArquivo } from './baixar'
import { fonteH18, type DadosH18, type PapelTeste } from './fonte'
import {
  formDe,
  GAVETAS,
  mascaraCnpj,
  mudancasConfig,
  mudancasEmpresa,
  ondeFica,
  qtdMudancas,
  REGIMES,
  temErro,
  validar,
  type CampoErro,
  type Erros,
  type Form,
  type Secao,
} from './regras'

const ACAO = 'config.editar'
const CAMPOS_EMPRESA: (keyof Form)[] = ['razao_social', 'nome_fantasia', 'cnpj', 'ie', 'regime']

export default function TelaConfiguracoes() {
  const { sessao } = useSessao()
  const tamanho = useTamanho()
  const lojaId = sessao?.loja.id ?? ''
  const [dados, setDados] = useState<DadosH18 | null>(null)
  const [f, setF] = useState<Form | null>(null)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [erros, setErros] = useState<Erros>({})
  const [salvando, setSalvando] = useState(false)
  const [mensagem, setMensagem] = useState<{ tom: 'positivo' | 'erro' | 'aviso'; titulo: string; texto?: string } | null>(null)
  const [impressoras, setImpressoras] = useState<string[]>([])
  const aut = useAutorizacao({ fonte: () => fonteH18().autorizacao ?? fonteAutorizacaoReal, lojaId })

  const carregar = useCallback(async () => {
    if (!lojaId) return null
    try {
      const d = await fonteH18().carregar(lojaId)
      setDados(d)
      setErroCarga(null)
      return d
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Erro no servidor')
      return null
    }
  }, [lojaId])

  useEffect(() => {
    setDados(null)
    setF(null)
    void carregar().then((d) => d && setF(formDe(d)))
    void fonteH18()
      .impressoras()
      .then(setImpressoras)
      .catch(() => setImpressoras([]))
  }, [carregar])

  const qtd = useMemo(() => (dados && f ? qtdMudancas(f, dados) : 0), [dados, f])

  function mudar<K extends keyof Form>(campo: K, valor: Form[K]) {
    setF((a) => (a ? { ...a, [campo]: valor } : a))
    setErros((e) => {
      const r: Erros = {}
      for (const [s, campos] of Object.entries(e) as [Secao, Partial<Record<CampoErro, string>>][]) {
        const { [campo]: _fora, geral: _g, ...resto } = campos ?? {}
        void _fora
        void _g
        r[s] = resto
      }
      return r
    })
    setMensagem(null)
  }

  async function salvar() {
    if (!dados || !f || salvando || qtd === 0) return
    const v = validar(f)
    setErros(v)
    if (temErro(v)) {
      setMensagem({ tom: 'erro', titulo: 'Confira os campos marcados', texto: 'Nada foi gravado' })
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    const empresa = mudancasEmpresa(f, dados.empresa)
    const { regras, equipamentos } = mudancasConfig(f, dados.config)
    const config = { ...regras, ...equipamentos }
    const novos: Erros = {}
    const falhou = { empresa: false, config: false }
    setSalvando(true)
    setMensagem(null)
    try {
      await aut.lote(async () => {
        if (Object.keys(empresa).length) {
          try {
            await aut.executar(ACAO, 'Alterar os dados da empresa', (t) => fonteH18().salvarEmpresa(lojaId, empresa, t))
          } catch (e) {
            if (autorizacaoCancelada(e)) throw e
            const [s, c] = ondeFica(e instanceof ErroRpc ? e.codigo : 'erro', 'empresa')
            ;(novos[s] ??= {})[c] = e instanceof Error ? e.message : 'Erro no servidor'
            falhou.empresa = true
          }
        }
        if (Object.keys(config).length) {
          try {
            await aut.executar(ACAO, 'Alterar as configurações da loja', (t) => fonteH18().salvarConfig(lojaId, config, t))
            if (Object.keys(equipamentos).length) aplicarEquipamentosDaLoja({ ...dados.config, ...equipamentos })
          } catch (e) {
            if (autorizacaoCancelada(e)) throw e
            const soEquip = Object.keys(regras).length === 0
            const [s, c] = ondeFica(e instanceof ErroRpc ? e.codigo : 'erro', 'config')
            ;(novos[soEquip ? 'equipamentos' : s] ??= {})[c] = e instanceof Error ? e.message : 'Erro no servidor'
            falhou.config = true
          }
        }
      })
    } catch (e) {
      if (!autorizacaoCancelada(e)) setMensagem({ tom: 'erro', titulo: 'As alterações não foram salvas', texto: e instanceof Error ? e.message : undefined })
      setSalvando(false)
      return
    }
    const d = await carregar()
    if (d) {
      // O que falhou continua como estava digitado; o resto volta do banco.
      const base = formDe(d)
      const manter = (Object.keys(f) as (keyof Form)[]).filter((k) => (CAMPOS_EMPRESA.includes(k) ? falhou.empresa : falhou.config))
      setF({ ...base, ...Object.fromEntries(manter.map((k) => [k, f[k]])) } as Form)
    }
    setErros(novos)
    setSalvando(false)
    if (temErro(novos)) setMensagem({ tom: 'erro', titulo: 'Parte das alterações não foi salva', texto: 'Veja o erro dentro da seção' })
    else setMensagem({ tom: 'positivo', titulo: 'Alterações salvas' })
  }

  useTeclas({ 'Ctrl+S': (e) => (e.preventDefault(), void salvar()) }, { tambemEmCampo: true })

  if (!dados || !f) {
    return (
      <div className="flex flex-col gap-6">
        <Cabecalho sub={sessao ? `Loja ${sessao.loja.sigla}${sessao.loja.cidade ? ` · ${sessao.loja.cidade}-${sessao.loja.uf}` : ''}` : ''} />
        {erroCarga ? (
          <Aviso tom="erro" titulo="Não foi possível carregar as configurações" acao={<Botao tamanho="compacto" onClick={() => void carregar().then((d) => d && setF(formDe(d)))}>Tentar de novo</Botao>}>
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

  const botaoSalvar = (cls?: string) => (
    <Botao variante="principal" icone="ok" disabled={salvando || qtd === 0} onClick={() => void salvar()} className={cls}>
      {salvando ? 'Salvando' : 'Salvar alterações'}
    </Botao>
  )
  const e = erros

  return (
    <div className="flex flex-col gap-5">
      <Cabecalho
        sub={`Loja ${sessao?.loja.sigla ?? ''}${sessao?.loja.cidade ? ` · ${sessao.loja.cidade}-${sessao.loja.uf}` : ''}`}
        direita={
          <div className="flex items-center gap-3 max-tablet:hidden">
            {qtd > 0 && (
              <span className="text-meta text-apagado">
                <span className="font-mono">{qtd}</span> {qtd === 1 ? 'alteração não salva' : 'alterações não salvas'}
              </span>
            )}
            {botaoSalvar()}
          </div>
        }
      />

      {mensagem && (
        <Aviso tom={mensagem.tom} titulo={mensagem.titulo} acao={<Botao tamanho="compacto" variante="fantasma" onClick={() => setMensagem(null)}>Fechar</Botao>}>
          {mensagem.texto}
        </Aviso>
      )}

      <div className="grid gap-4 computador:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] computador:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <Secao titulo="Empresa" erro={e.empresa?.geral}>
            <div className="grid gap-4 tablet:grid-cols-2">
              <Campo rotulo="Razão social" value={f.razao_social} onChange={(x) => mudar('razao_social', x.target.value)} erro={e.empresa?.razao_social} maxLength={120} />
              <Campo rotulo="Nome fantasia" value={f.nome_fantasia} onChange={(x) => mudar('nome_fantasia', x.target.value)} erro={e.empresa?.nome_fantasia} ajuda="Sai no cupom e nos relatórios" maxLength={60} />
              <Campo rotulo="CNPJ" placeholder="CNPJ a informar" inputMode="numeric" mono value={f.cnpj} onChange={(x) => mudar('cnpj', mascaraCnpj(x.target.value))} erro={e.empresa?.cnpj} />
              <Campo rotulo="Inscrição estadual" placeholder="A informar" value={f.ie} onChange={(x) => mudar('ie', x.target.value)} erro={e.empresa?.ie} maxLength={20} />
              <CampoSelecao rotulo="Regime" value={f.regime} onChange={(x) => mudar('regime', x.target.value as Form['regime'])}>
                {REGIMES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.rotulo}
                  </option>
                ))}
              </CampoSelecao>
              <Campo rotulo="Tabela IBPT" readOnly value={dados.empresa.tabela_ibpt ?? 'Não importada'} />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Botao icone="upload" disabled title="Aguarda a importação da tabela no servidor">
                Importar tabela IBPT
              </Botao>
              <span className="text-meta text-apagado">A importação da tabela aguarda o servidor</span>
            </div>
          </Secao>

          {tamanho !== 'computador' && <Regras f={f} e={e} mudar={mudar} />}

          <Secao titulo="Equipamentos" erro={e.equipamentos?.geral}>
            <div className="flex flex-col gap-4">
              <Impressora papel="cupom" rotulo="Impressora do cupom" valor={f.impressora_cupom} aoMudar={(v) => mudar('impressora_cupom', v)} f={f} dados={dados} impressoras={impressoras} aoAvisar={setMensagem} />
              <Impressora papel="danfe" rotulo="Impressora do DANFE" valor={f.impressora_danfe} aoMudar={(v) => mudar('impressora_danfe', v)} f={f} dados={dados} impressoras={impressoras} aoAvisar={setMensagem} ajudaVazio="Vazia, o DANFE sai na impressora do cupom" />
              <CampoSelecao rotulo="Gaveta" value={f.gaveta} onChange={(x) => mudar('gaveta', x.target.value)} ajuda="A gaveta só abre sozinha no pagamento em dinheiro">
                {GAVETAS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.rotulo}
                  </option>
                ))}
              </CampoSelecao>
            </div>
          </Secao>

          <Backup dados={dados} aut={aut} aoAvisar={setMensagem} aoFeito={() => void carregar()} />
        </div>

        {tamanho === 'computador' && (
          <div className="flex min-w-0 flex-col">
            <Regras f={f} e={e} mudar={mudar} />
          </div>
        )}
      </div>

      <div className="sticky bottom-0 z-20 -mx-4 border-t border-linha bg-fundo px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 tablet:hidden">
        {botaoSalvar('w-full')}
      </div>
      {qtd > 0 && (
        <p className="text-meta text-apagado computador:hidden max-tablet:hidden">
          <span className="font-mono">{qtd}</span> {qtd === 1 ? 'alteração não salva' : 'alterações não salvas'}
        </p>
      )}
      {aut.janela}
    </div>
  )
}

/** "Impressora do DANFE" → "impressora do DANFE" (só a primeira letra desce). */
const nomeDe = (rotulo: string) => rotulo.charAt(0).toLowerCase() + rotulo.slice(1)

function Cabecalho({ sub, direita }: { sub: string; direita?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
      <div>
        <h1 className="text-pagina-celular font-medium tablet:text-pagina">Configurações</h1>
        <p className="mt-1 text-celula text-secundario">{sub}</p>
      </div>
      {direita}
    </div>
  )
}

function Secao({ titulo, erro, children }: { titulo: string; erro?: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-4 rounded-cartao border border-linha bg-cartao px-5 py-4">
      <h2 id={id} className="text-destaque">
        {titulo}
      </h2>
      {erro && <Aviso tom="erro" titulo={erro} />}
      {children}
    </section>
  )
}

function LinhaNumero({ rotulo, sub, children }: { rotulo: string; sub?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex flex-col">
        <span className="text-corpo">{rotulo}</span>
        {sub && <span className="text-meta text-apagado">{sub}</span>}
      </span>
      {children}
    </div>
  )
}

function Regras({ f, e, mudar }: { f: Form; e: Erros; mudar: <K extends keyof Form>(c: K, v: Form[K]) => void }) {
  const r = e.regras ?? {}
  const idParcelas = useId()
  const linha = 'w-full flex-row-reverse justify-between'
  return (
    <Secao titulo="Regras do caixa" erro={r.geral}>
      <div className="flex flex-col gap-3">
        <Chave className={linha} rotulo="Fechamento cego" ligada={f.fechamento_cego} aoMudar={(v) => mudar('fechamento_cego', v)} />
        <LinhaNumero rotulo="Fundo de troco sugerido">
          <Campo aria-label="Fundo de troco sugerido" className="w-32" mono inputMode="decimal" sufixo="R$" value={f.fundo_troco} onChange={(x) => mudar('fundo_troco', x.target.value)} erro={r.fundo_troco} />
        </LinhaNumero>
        <LinhaNumero rotulo="Desconto máximo sem senha">
          <Campo aria-label="Desconto máximo sem senha" className="w-32" mono inputMode="decimal" sufixo="%" value={f.desconto_max} onChange={(x) => mudar('desconto_max', x.target.value)} erro={r.desconto_max} />
        </LinhaNumero>
        <Chave className={linha} rotulo="Cancelar item pede senha" ligada={f.cancelar_item_pede_senha} aoMudar={(v) => mudar('cancelar_item_pede_senha', v)} />
        <Chave className={linha} rotulo="Cancelar cupom pede senha" ligada={f.cancelar_cupom_pede_senha} aoMudar={(v) => mudar('cancelar_cupom_pede_senha', v)} />
        <Chave className={linha} rotulo="Importar o DAV no NFC-e ao finalizar" ligada={f.importar_dav} aoMudar={(v) => mudar('importar_dav', v)} />
      </div>

      <div className="flex flex-col gap-3 border-t border-linha pt-4">
        <span className="text-meta text-apagado">Venda a prazo</span>
        <Chave className={linha} rotulo="Venda a prazo" sub={f.venda_prazo ? undefined : 'Desligada, a forma PRAZO some do caixa'} ligada={f.venda_prazo} aoMudar={(v) => mudar('venda_prazo', v)} />
        <fieldset disabled={!f.venda_prazo} className={cx('flex flex-col gap-3', !f.venda_prazo && 'opacity-60')}>
          <LinhaNumero rotulo="Vencimento padrão" sub="De 1 a 120 dias">
            <Campo aria-label="Vencimento padrão" className="w-32" mono inputMode="numeric" sufixo="dias" value={f.vencimento} onChange={(x) => mudar('vencimento', x.target.value.replace(/\D/g, ''))} erro={r.vencimento} />
          </LinhaNumero>
          <div className="flex flex-col gap-1">
            <span id={idParcelas} className="text-corpo">
              Parcelas
            </span>
            <div role="radiogroup" aria-labelledby={idParcelas} className="flex flex-col gap-x-7 tablet:flex-row">
              {[
                [1, 'Vencimento único'],
                [2, 'Até 2x'],
                [3, 'Até 3x'],
              ].map(([n, t]) => (
                <Opcao key={n} name={idParcelas} rotulo={t} checked={f.parcelas === n} onChange={() => mudar('parcelas', Number(n))} />
              ))}
            </div>
          </div>
          <LinhaNumero rotulo="Multa por atraso" sub="Máximo 2%">
            <Campo aria-label="Multa por atraso" className="w-32" mono inputMode="decimal" sufixo="%" value={f.multa} onChange={(x) => mudar('multa', x.target.value)} erro={r.multa} />
          </LinhaNumero>
          <LinhaNumero rotulo="Juros de atraso ao mês" sub="Contados por dia · máximo 10%">
            <Campo aria-label="Juros de atraso ao mês" className="w-32" mono inputMode="decimal" sufixo="%" value={f.juros} onChange={(x) => mudar('juros', x.target.value)} erro={r.juros} />
          </LinhaNumero>
        </fieldset>
      </div>
      <p className="border-t border-linha pt-3 text-meta text-apagado">As Configurações do caixa (Menu do DAV, com senha do supervisor) continuam no caixa</p>
    </Secao>
  )
}

function Impressora({
  papel,
  rotulo,
  valor,
  aoMudar,
  f,
  dados,
  impressoras,
  aoAvisar,
  ajudaVazio,
}: {
  papel: PapelTeste
  rotulo: string
  valor: string
  aoMudar: (v: string) => void
  f: Form
  dados: DadosH18
  impressoras: string[]
  aoAvisar: (m: { tom: 'positivo' | 'erro' | 'aviso'; titulo: string; texto?: string }) => void
  ajudaVazio?: string
}) {
  const idLista = useId()
  const [testando, setTestando] = useState(false)

  async function testar() {
    setTestando(true)
    try {
      const equip = { impressora_cupom: f.impressora_cupom.trim() || null, impressora_danfe: f.impressora_danfe.trim() || null, gaveta: f.gaveta || null }
      const gravados = { impressora_cupom: dados.config.impressora_cupom, impressora_danfe: dados.config.impressora_danfe, gaveta: dados.config.gaveta }
      const r = await fonteH18().imprimirTeste(papel, equip, gravados)
      aoAvisar({ tom: r.aviso ? 'aviso' : 'positivo', titulo: `Página de teste enviada para a ${nomeDe(rotulo)}`, texto: r.aviso })
    } catch (e) {
      aoAvisar({ tom: 'erro', titulo: `A ${nomeDe(rotulo)} não imprimiu`, texto: e instanceof Error ? e.message : undefined })
    } finally {
      setTestando(false)
    }
  }

  return (
    <div className="flex items-start gap-3">
      <Campo
        className="flex-1"
        rotulo={rotulo}
        list={impressoras.length ? idLista : undefined}
        placeholder="Nome no Windows, rede:IP ou serial:COM3"
        value={valor}
        onChange={(x) => aoMudar(x.target.value)}
        ajuda={valor.trim() ? undefined : (ajudaVazio ?? 'Vazia, abre a impressão do navegador')}
        autoComplete="off"
        spellCheck={false}
      />
      {impressoras.length > 0 && (
        <datalist id={idLista}>
          {impressoras.map((i) => (
            <option key={i} value={i} />
          ))}
        </datalist>
      )}
      <Botao icone="impressora" disabled={testando} onClick={() => void testar()} className="mt-5 shrink-0" aria-label={`Imprimir teste na ${nomeDe(rotulo)}`}>
        <span className="max-tablet:hidden">Imprimir teste</span>
      </Botao>
    </div>
  )
}

function Backup({ dados, aut, aoAvisar, aoFeito }: { dados: DadosH18; aut: UsoAutorizacao; aoAvisar: (m: { tom: 'positivo' | 'erro' | 'aviso'; titulo: string; texto?: string }) => void; aoFeito: () => void }) {
  const [fazendo, setFazendo] = useState(false)
  const b = dados.backup
  async function fazer() {
    setFazendo(true)
    try {
      const arquivo = await aut.executar('backup.fazer', 'Fazer a cópia de segurança', (t) => fonteH18().fazerBackup(t))
      baixarArquivo(arquivo)
      aoAvisar({ tom: 'positivo', titulo: 'Cópia de segurança gerada', texto: `${arquivo.nome} baixado, com os dados e sem as senhas` })
      aoFeito()
    } catch (e) {
      if (autorizacaoCancelada(e)) return
      const nao = e instanceof ErroRpc && e.codigo === 'nao_implementado'
      aoAvisar({
        tom: 'erro',
        titulo: nao ? 'O backup ainda não pode ser gerado' : 'O backup não foi gerado',
        texto: nao ? 'Falta a função do servidor que monta o arquivo sem as senhas' : e instanceof Error ? e.message : undefined,
      })
    } finally {
      setFazendo(false)
    }
  }
  return (
    <Secao titulo="Cópia de segurança">
      <div className="flex flex-col gap-2 text-celula">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span className="text-secundario">Última cópia baixada</span>
          <span className="font-mono">{b.ultimo ? `${formatar.dataHora(b.ultimo.criado_em)}${b.ultimo.por ? ` · ${b.ultimo.por}` : ''}` : 'Nenhuma ainda'}</span>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span className="text-secundario">
            {b.nuvem && b.nuvem.situacao === 'configurada'
              ? `Nuvem: todo dia às ${b.nuvem.horario ?? '—'}${b.nuvem.copias ? `, ${b.nuvem.copias} cópias` : ''}`
              : 'Nuvem: não configurada'}
          </span>
          <span className="text-meta text-apagado">Em Integrações</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Botao icone="baixar" disabled={fazendo} onClick={() => void fazer()}>
          {fazendo ? 'Gerando' : 'Fazer backup'}
        </Botao>
        <span className="text-meta text-apagado">Arquivo com os dados, sem as senhas</span>
      </div>
    </Secao>
  )
}
