// H19 Usuários e permissões (RT-04 · BD-02). Lista de usuários com perfil, loja, terminal fixo e situação;
// Novo usuário e Editar; permissões por perfil e ajustes por usuário. Toda gravação vai pelas RPCs do
// contrato (salvar_usuario, definir_senha_usuario, salvar_permissoes_perfil, salvar_permissoes_usuario);
// sem a permissão, o banco pede a senha do administrador (useAutorizacao).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ErroRpc } from '@/lib/rpc'
import { AUTORIZACAO_CANCELADA as CANCELADO, recarregar, useAutorizacao, useSessao } from '@/lib/sessao'
import { Abas, Aviso, Botao, Situacao, SimNao, Tabela, useTamanho, type ColunaTabela } from '@/ui'
import { fonteH19 } from './fonte'
import { JanelaUsuario } from './JanelaUsuario'
import { PermissoesPerfil, type RascunhoPerfil } from './PermissoesPerfil'
import { PermissoesUsuario } from './PermissoesUsuario'
import { campoDoErro, diferencaAjustes, alternarAjuste, mesmoConjunto, perfilTem, textoLoja, textoTerminal, type ErrosForm, type FormUsuario } from './regras'
import type { AjustesUsuario, DadosH19, UsuarioH19 } from './tipos'

type Mensagem = { tom: 'positivo' | 'erro' | 'aviso'; titulo: string; texto?: string }

const ACAO = 'usuarios.gerenciar'

function textoErro(e: unknown, oQue: 'senha' | 'conta' | 'geral' = 'geral'): string {
  if (e instanceof ErroRpc && e.codigo === 'nao_implementado') {
    if (oQue === 'senha') return 'O servidor ainda não grava senhas (definir_senha_usuario). Tente de novo quando a função estiver pronta'
    if (oQue === 'conta') return 'A conta para entrar no sistema ainda não pode ser criada: falta a função usuarios-admin no servidor'
  }
  return e instanceof Error ? e.message : 'Erro no servidor. Tente de novo'
}

function lerLimite(texto: string): number | null {
  const t = texto.trim().replace(',', '.')
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null
  const n = Number(t)
  return n >= 0 && n <= 100 ? n : null
}

function limiteTexto(n: number): string {
  return String(Number(n)).replace('.', ',')
}

function juntarNomes(nomes: string[]): string {
  if (nomes.length <= 1) return nomes.join('')
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
}

function rascunhoDe(d: DadosH19): Record<string, RascunhoPerfil> {
  return Object.fromEntries(d.perfis.map((p) => [p.id, { chaves: [...(d.perfilPermissoes[p.id] ?? [])], limite: limiteTexto(p.limite_desconto) }]))
}

export default function TelaUsuarios() {
  const { sessao } = useSessao()
  const tamanho = useTamanho()
  const [dados, setDados] = useState<DadosH19 | null>(null)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [aba, setAba] = useState<'perfil' | 'usuario'>('perfil')
  const [janela, setJanela] = useState<{ id: string | null; aviso?: { titulo: string; texto?: string } } | null>(null)
  const [mensagem, setMensagem] = useState<Mensagem | null>(null)
  const [rascPerfis, setRascPerfis] = useState<Record<string, RascunhoPerfil>>({})
  const [errosLimite, setErrosLimite] = useState<Record<string, string | undefined>>({})
  const [ajustesOrig, setAjustesOrig] = useState<AjustesUsuario | null>(null)
  const [ajustesRasc, setAjustesRasc] = useState<AjustesUsuario | null>(null)
  const [trocarPara, setTrocarPara] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const aut = useAutorizacao({ fonte: fonteH19 })

  const carregar = useCallback(async (manterRascunho = false) => {
    try {
      const d = await fonteH19().carregar()
      setDados(d)
      setErroCarga(null)
      if (!manterRascunho) setRascPerfis(rascunhoDe(d))
      setSel((s) => (s && d.usuarios.some((u) => u.id === s) ? s : (d.usuarios[0]?.id ?? null)))
      return d
    } catch (e) {
      setErroCarga(textoErro(e))
      return null
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  // Ajustes do usuário escolhido (Por usuário).
  useEffect(() => {
    if (!sel) return
    let vivo = true
    setAjustesOrig(null)
    setAjustesRasc(null)
    fonteH19()
      .ajustesDoUsuario(sel)
      .then((a) => {
        if (!vivo) return
        setAjustesOrig(a)
        setAjustesRasc(a)
      })
      .catch((e) => vivo && setMensagem({ tom: 'erro', titulo: 'Não foi possível ler as permissões do usuário', texto: textoErro(e) }))
    return () => {
      vivo = false
    }
  }, [sel])

  const usuarioSel = dados?.usuarios.find((u) => u.id === sel) ?? null
  const principal = dados?.usuarios.find((u) => u.principal)

  const perfisAlterados = useMemo(() => {
    if (!dados) return []
    return dados.perfis.filter((p) => {
      const r = rascPerfis[p.id]
      if (!r) return false
      const chavesMudaram = !p.eh_administrador && !mesmoConjunto(r.chaves, dados.perfilPermissoes[p.id] ?? [])
      const limiteMudou = !p.eh_administrador && lerLimite(r.limite) !== Number(p.limite_desconto)
      return chavesMudaram || limiteMudou
    })
  }, [dados, rascPerfis])

  const difUsuario = ajustesOrig && ajustesRasc ? diferencaAjustes(ajustesOrig, ajustesRasc) : {}
  const qtdUsuario = Object.keys(difUsuario).length

  function escolherUsuario(id: string) {
    if (id === sel) return
    if (qtdUsuario > 0) setTrocarPara(id)
    else setSel(id)
  }

  function afetaMinhaSessao(usuarioId?: string, perfilId?: string) {
    if (!sessao) return false
    return (usuarioId && usuarioId === sessao.usuario.id) || (perfilId && perfilId === sessao.usuario.perfil.id)
  }

  // ---------- Novo usuário / Editar ----------

  async function salvarUsuario(f: FormUsuario): Promise<{ erros?: ErrosForm; id?: string }> {
    if (!dados) return {}
    const antes = f.id ? dados.usuarios.find((u) => u.id === f.id) : undefined
    let id: string | null = null
    let falhaSenha: string | null = null
    let falhaConta: string | null = null
    try {
      await aut.lote(async () => {
        id = await aut.executar(ACAO, f.id ? `Editar o usuário ${f.nome.trim()}` : `Cadastrar o usuário ${f.nome.trim()}`, (tok) => fonteH19().salvarUsuario(f, tok))
        const novoId = id
        if (!f.senha) return
        try {
          await aut.executar(ACAO, `Definir a senha de ${f.nome.trim()}`, (tok) => fonteH19().definirSenha(novoId, f.senha, tok))
        } catch (e) {
          if (e instanceof ErroRpc && e.codigo === CANCELADO) throw e
          falhaSenha = textoErro(e, 'senha')
        }
        if (f.email.trim() && !antes?.auth_id) {
          try {
            await aut.executar(ACAO, `Criar a conta de ${f.nome.trim()}`, (tok) => fonteH19().criarConta({ usuario_id: novoId, email: f.email.trim(), senha: f.senha, token: tok }))
          } catch (e) {
            if (e instanceof ErroRpc && e.codigo === CANCELADO) throw e
            falhaConta = textoErro(e, 'conta')
          }
        }
      })
    } catch (e) {
      if (!id) {
        if (e instanceof ErroRpc && e.codigo === CANCELADO) return {}
        const codigo = e instanceof ErroRpc ? e.codigo : 'erro'
        return { erros: { [campoDoErro(codigo)]: textoErro(e) } }
      }
    }
    if (!id) return {}
    await carregar(true)
    setSel(id)
    if (afetaMinhaSessao(id)) void recarregar().catch(() => null)
    if (falhaSenha || falhaConta) {
      setJanela({
        id,
        aviso: {
          titulo: falhaSenha ? 'Usuário salvo, mas a senha não foi gravada' : 'Usuário salvo, mas a conta para entrar não foi criada',
          texto: [falhaSenha, falhaConta].filter(Boolean).join('. '),
        },
      })
      return { id }
    }
    setJanela(null)
    setMensagem({ tom: 'positivo', titulo: f.id ? `Usuário ${f.nome.trim()} salvo` : `Usuário ${f.nome.trim()} cadastrado` })
    return { id }
  }

  // ---------- Permissões por perfil ----------

  // Estáveis (useCallback) para a grade memorizada não redesenhar 62 × 5 marcações a cada mudança da tela.
  const marcarPerfil = useCallback((perfilId: string, chave: string, ligada: boolean) => {
    setRascPerfis((r) => {
      const atual = r[perfilId] ?? { chaves: [], limite: '0' }
      const chaves = ligada ? [...new Set([...atual.chaves, chave])] : atual.chaves.filter((c) => c !== chave)
      return { ...r, [perfilId]: { ...atual, chaves } }
    })
  }, [])

  const mudarLimite = useCallback((perfilId: string, valor: string) => {
    setRascPerfis((r) => ({ ...r, [perfilId]: { ...(r[perfilId] ?? { chaves: [] }), limite: valor } }))
    setErrosLimite((e) => ({ ...e, [perfilId]: undefined }))
  }, [])

  async function salvarPerfis() {
    if (!dados || salvando) return
    const erros: Record<string, string | undefined> = {}
    for (const p of perfisAlterados) if (lerLimite(rascPerfis[p.id].limite) == null) erros[p.id] = `Limite de desconto de ${p.nome}: de 0 a 100%`
    setErrosLimite(erros)
    if (Object.values(erros).some(Boolean)) return
    setSalvando(true)
    setMensagem(null)
    let salvos = 0
    try {
      await aut.lote(async () => {
        for (const p of perfisAlterados) {
          const r = rascPerfis[p.id]
          const limite = lerLimite(r.limite)
          await aut.executar(ACAO, `Alterar as permissões do perfil ${p.nome}`, (tok) =>
            fonteH19().salvarPermissoesPerfil(p.id, r.chaves, limite !== Number(p.limite_desconto) ? limite : null, tok),
          )
          salvos++
        }
      })
      setMensagem({ tom: 'positivo', titulo: 'Permissões dos perfis salvas' })
      if (perfisAlterados.some((p) => afetaMinhaSessao(undefined, p.id))) void recarregar().catch(() => null)
      await carregar()
    } catch (e) {
      if (salvos > 0) await carregar(true)
      if (!(e instanceof ErroRpc && e.codigo === CANCELADO)) setMensagem({ tom: 'erro', titulo: 'As permissões não foram salvas', texto: textoErro(e) })
    } finally {
      setSalvando(false)
    }
  }

  // ---------- Permissões por usuário ----------

  function marcarUsuario(chave: string) {
    if (!dados || !usuarioSel || !ajustesRasc) return
    setAjustesRasc(alternarAjuste(ajustesRasc, chave, perfilTem(dados, usuarioSel.perfil_id, chave)))
  }

  async function salvarAjustes() {
    if (!usuarioSel || !ajustesRasc || salvando || qtdUsuario === 0) return
    setSalvando(true)
    setMensagem(null)
    try {
      await aut.lote(() => aut.executar(ACAO, `Alterar as permissões de ${usuarioSel.nome}`, (tok) => fonteH19().salvarAjustes(usuarioSel.id, difUsuario, tok)))
      setAjustesOrig(ajustesRasc)
      setMensagem({ tom: 'positivo', titulo: `Permissões de ${usuarioSel.nome} salvas` })
      if (afetaMinhaSessao(usuarioSel.id)) void recarregar().catch(() => null)
    } catch (e) {
      if (!(e instanceof ErroRpc && e.codigo === CANCELADO)) setMensagem({ tom: 'erro', titulo: 'As permissões não foram salvas', texto: textoErro(e) })
    } finally {
      setSalvando(false)
    }
  }

  // ---------- desenho ----------

  if (!dados) {
    return (
      <div className="flex flex-col gap-6">
        <Cabecalho />
        {erroCarga ? (
          <Aviso tom="erro" titulo="Não foi possível carregar os usuários" acao={<Botao tamanho="compacto" onClick={() => void carregar()}>Tentar de novo</Botao>}>
            {erroCarga}
          </Aviso>
        ) : (
          <p className="text-celula text-apagado" aria-busy="true">
            Carregando usuários
          </p>
        )}
      </div>
    )
  }

  const nomePerfil = (id: string) => dados.perfis.find((p) => p.id === id)?.nome ?? ''
  // Computador: lista e permissões lado a lado; a loja vai junto do nome para caber.
  const lado = tamanho === 'computador'
  const colunas: ColunaTabela<UsuarioH19>[] = [
    {
      id: 'nome',
      titulo: lado ? 'Nome · loja' : 'Nome',
      principal: true,
      largura: 'minmax(0,1fr)',
      celula: (u) =>
        lado ? (
          <>
            {u.nome}
            <span className="whitespace-nowrap text-apagado"> · {textoLoja(dados, u.loja_id)}</span>
          </>
        ) : (
          u.nome
        ),
    },
    { id: 'perfil', titulo: 'Perfil', celula: (u) => nomePerfil(u.perfil_id), largura: lado ? 'minmax(0,1.1fr)' : 'minmax(0,1.35fr)' },
    ...(lado ? [] : [{ id: 'loja', titulo: 'Loja', celula: (u: UsuarioH19) => textoLoja(dados, u.loja_id), largura: '56px' }]),
    { id: 'terminal', titulo: 'Terminal fixo', celula: (u) => textoTerminal(dados, u.terminal_fixo_id), largura: '84px' },
    {
      id: 'situacao',
      titulo: 'Situação',
      celula: (u) => <Situacao tom={u.ativo ? 'positivo' : 'apagado'}>{u.ativo ? 'Ativo' : 'Inativo'}</Situacao>,
      largura: '72px',
    },
  ]
  const comCaixa = dados.usuarios.filter((u) => dados.comCaixaAberto.includes(u.id) && u.ativo).map((u) => u.nome)
  const qtdPerfis = perfisAlterados.length
  const sujo = aba === 'perfil' ? qtdPerfis > 0 : qtdUsuario > 0
  const usuarioJanela = janela?.id ? (dados.usuarios.find((u) => u.id === janela.id) ?? null) : null

  return (
    <div className="flex flex-col gap-6 tablet:gap-7">
      <Cabecalho principal={principal?.nome} aoNovo={() => setJanela({ id: null })} />

      {mensagem && (
        <Aviso tom={mensagem.tom} titulo={mensagem.titulo} acao={<Botao tamanho="compacto" variante="fantasma" onClick={() => setMensagem(null)}>Fechar</Botao>}>
          {mensagem.texto}
        </Aviso>
      )}

      <div className="grid gap-8 computador:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] computador:gap-6">
        <section aria-labelledby="h19-usuarios" className="flex min-w-0 flex-col gap-3">
          <h2 id="h19-usuarios" className="text-destaque font-medium">
            Usuários
          </h2>
          <Tabela
            rotulo="Usuários"
            colunas={colunas}
            linhas={dados.usuarios}
            chave={(u) => u.id}
            selecionada={sel}
            aoSelecionar={(id) => escolherUsuario(id)}
            aoAbrir={(u) => setJanela({ id: u.id })}
            apagada={(u) => !u.ativo}
            cartao={(u) => ({
              titulo: u.nome,
              sub: `${nomePerfil(u.perfil_id)} · ${textoTerminal(dados, u.terminal_fixo_id)} · ${textoLoja(dados, u.loja_id)}`,
              direitaSub: <Situacao tom={u.ativo ? 'positivo' : 'apagado'}>{u.ativo ? 'Ativo' : 'Inativo'}</Situacao>,
            })}
          />
          <p className="text-meta text-apagado">
            {comCaixa.length > 0 && `${juntarNomes(comCaixa)} ${comCaixa.length > 1 ? 'estão' : 'está'} com o caixa aberto e não ${comCaixa.length > 1 ? 'podem' : 'pode'} ser desativado${comCaixa.length > 1 ? 's' : ''}. `}
            <span className="max-tablet:hidden">Enter ou duplo clique edita</span>
            <span className="tablet:hidden">Toque no usuário para editar</span>
          </p>
          {usuarioSel && (
            <div className="max-tablet:hidden">
              <Botao icone="editar" tamanho="compacto" onClick={() => setJanela({ id: usuarioSel.id })}>
                Editar {usuarioSel.nome}
              </Botao>
            </div>
          )}
        </section>

        <section aria-labelledby="h19-permissoes" className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-end gap-x-9 gap-y-2">
            <h2 id="h19-permissoes" className="pb-2.5 text-destaque font-medium">
              Permissões
            </h2>
            <Abas
              rotulo="Permissões"
              ativa={aba}
              aoMudar={(a) => setAba(a as 'perfil' | 'usuario')}
              itens={[
                { id: 'perfil', rotulo: 'Por perfil', contagem: qtdPerfis || undefined },
                { id: 'usuario', rotulo: 'Por usuário', contagem: qtdUsuario || undefined },
              ]}
            />
          </div>

          {aba === 'perfil' ? (
            <PermissoesPerfil dados={dados} rascunho={rascPerfis} errosLimite={errosLimite} aoMarcar={marcarPerfil} aoMudarLimite={mudarLimite} />
          ) : (
            <PermissoesUsuario dados={dados} usuario={usuarioSel} ajustes={ajustesRasc} aoEscolherUsuario={escolherUsuario} aoMarcar={marcarUsuario} />
          )}

          {sujo && (
            <div
              role="region"
              aria-label="Alterações não salvas"
              className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-cartao border border-linha-forte bg-cartao px-4 py-3"
            >
              <span className="text-celula text-secundario">
                <span className="font-mono text-tinta">{aba === 'perfil' ? qtdPerfis : qtdUsuario}</span>{' '}
                {aba === 'perfil'
                  ? qtdPerfis === 1
                    ? 'perfil alterado'
                    : 'perfis alterados'
                  : qtdUsuario === 1
                    ? 'ajuste alterado'
                    : 'ajustes alterados'}
              </span>
              <div className="flex gap-2 max-tablet:w-full max-tablet:[&>*]:flex-1">
                <Botao
                  disabled={salvando}
                  onClick={() => {
                    if (aba === 'perfil') {
                      setRascPerfis(rascunhoDe(dados))
                      setErrosLimite({})
                    } else setAjustesRasc(ajustesOrig)
                  }}
                >
                  Descartar
                </Botao>
                <Botao variante="escuro" disabled={salvando} onClick={() => void (aba === 'perfil' ? salvarPerfis() : salvarAjustes())}>
                  {salvando ? 'Salvando' : 'Salvar alterações'}
                </Botao>
              </div>
            </div>
          )}
        </section>
      </div>

      {janela && (
        <JanelaUsuario
          dados={dados}
          usuario={usuarioJanela}
          aviso={janela.aviso}
          aoFechar={() => setJanela(null)}
          aoSalvar={salvarUsuario}
        />
      )}

      <SimNao
        aberta={!!trocarPara}
        titulo="Alterações não salvas"
        pergunta={`Descartar as alterações nas permissões de ${usuarioSel?.nome ?? ''}?`}
        rotuloSim="Descartar"
        rotuloNao="Voltar"
        perigo
        aoSim={() => {
          setSel(trocarPara)
          setTrocarPara(null)
        }}
        aoNao={() => setTrocarPara(null)}
      />

      {aut.janela}
    </div>
  )
}

function Cabecalho({ principal, aoNovo }: { principal?: string; aoNovo?: () => void }) {
  return (
    <div className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
      <div className="min-w-0">
        <h1 className="text-pagina-celular font-medium tablet:text-pagina">Usuários e permissões</h1>
        {principal && <p className="mt-1 text-celula text-secundario">Administrador principal: {principal}, com tudo liberado sempre</p>}
      </div>
      {aoNovo && (
        <Botao variante="principal" icone="mais" onClick={aoNovo} className="max-tablet:w-full">
          Novo usuário
        </Botao>
      )}
    </div>
  )
}
