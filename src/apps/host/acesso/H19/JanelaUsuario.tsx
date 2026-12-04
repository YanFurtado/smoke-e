// Novo usuário e Editar: nome (sem repetir), usuário, e-mail, perfil, loja, terminal fixo, senha + confirmar
// (mínimo 6 dígitos; em branco mantém a atual) e ativo. As recusas do banco aparecem no campo certo.
import { useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, CampoSelecao, Chave, Janela } from '@/ui'
import { donoDoTerminal, sugerirLogin, validarUsuario, type ErrosForm, type FormUsuario } from './regras'
import type { DadosH19, UsuarioH19 } from './tipos'

export interface JanelaUsuarioProps {
  dados: DadosH19
  /** null = Novo usuário */
  usuario: UsuarioH19 | null
  /** Grava; devolve erros por campo (do banco) ou nada quando deu certo. */
  aoSalvar: (f: FormUsuario) => Promise<{ erros?: ErrosForm; id?: string }>
  aoFechar: () => void
  /** Aviso vindo de fora (ex.: "Usuário salvo, mas a senha não foi gravada"). */
  aviso?: { titulo: string; texto?: string } | null
}

function inicial(dados: DadosH19, u: UsuarioH19 | null): FormUsuario {
  const operador = dados.perfis.find((p) => p.codigo === 'operador_caixa') ?? dados.perfis[dados.perfis.length - 1]
  return {
    id: u?.id ?? null,
    nome: u?.nome ?? '',
    login: u?.login ?? '',
    email: u?.email ?? '',
    perfilId: u?.perfil_id ?? operador?.id ?? '',
    lojaId: u ? u.loja_id : (dados.lojas[0]?.id ?? null),
    terminalId: u?.terminal_fixo_id ?? null,
    ativo: u?.ativo ?? true,
    senha: '',
    confirmar: '',
  }
}

export function JanelaUsuario({ dados, usuario, aoSalvar, aoFechar, aviso }: JanelaUsuarioProps) {
  const idForm = useId()
  const nomeRef = useRef<HTMLInputElement>(null)
  const [f, setF] = useState<FormUsuario>(() => inicial(dados, usuario))
  const [erros, setErros] = useState<ErrosForm>({})
  const [gravando, setGravando] = useState(false)
  const [loginTocado, setLoginTocado] = useState(!!usuario)

  const principal = !!usuario?.principal
  const caixaAberto = !!usuario && dados.comCaixaAberto.includes(usuario.id)
  const ativoTravado = principal || (caixaAberto && !!usuario?.ativo)

  const terminais = useMemo(
    () => dados.terminais.filter((t) => t.ativo && (f.lojaId == null || t.loja_id === f.lojaId)),
    [dados.terminais, f.lojaId],
  )
  const lojaDoTerminal = (id: string) => dados.lojas.find((l) => l.id === id)?.codigo ?? ''
  const outroDono = donoDoTerminal(dados, f.terminalId, f.id)

  function mudar<K extends keyof FormUsuario>(campo: K, valor: FormUsuario[K]) {
    setF((a) => {
      const novo = { ...a, [campo]: valor }
      if (campo === 'nome' && !loginTocado) novo.login = sugerirLogin(String(valor), dados.usuarios.map((x) => x.login))
      if (campo === 'lojaId' && a.terminalId) {
        const t = dados.terminais.find((x) => x.id === a.terminalId)
        if (t && valor != null && t.loja_id !== valor) novo.terminalId = null
      }
      return novo
    })
    setErros((e) => ({ ...e, [campo === 'perfilId' ? 'perfil' : campo === 'terminalId' ? 'terminal' : campo]: undefined, geral: undefined }))
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (gravando) return
    const v = validarUsuario(f, dados.usuarios)
    setErros(v)
    if (Object.values(v).some(Boolean)) {
      const primeiro = document.querySelector<HTMLElement>(`#${CSS.escape(idForm)} [aria-invalid="true"]`)
      primeiro?.focus()
      return
    }
    setGravando(true)
    try {
      const r = await aoSalvar(f)
      if (r.erros) setErros(r.erros)
      if (r.id) setF((a) => ({ ...a, id: r.id ?? a.id }))
    } finally {
      setGravando(false)
    }
  }

  return (
    <Janela
      aberta
      titulo={usuario ? `Editar usuário · ${usuario.nome}` : 'Novo usuário'}
      aoFechar={aoFechar}
      largura={600}
      focoInicial={nomeRef}
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao type="submit" form={idForm} variante="principal" tecla="Enter" disabled={gravando}>
            {gravando ? 'Salvando' : 'Salvar'}
          </Botao>
        </>
      }
    >
      <form id={idForm} noValidate onSubmit={(e) => void enviar(e)} className="flex flex-col gap-5">
        {aviso && (
          <Aviso tom="erro" titulo={aviso.titulo}>
            {aviso.texto}
          </Aviso>
        )}
        {erros.geral && <Aviso tom="erro" titulo={erros.geral} />}

        <div className="grid gap-4 tablet:grid-cols-2">
          <Campo ref={nomeRef} rotulo="Nome" value={f.nome} onChange={(e) => mudar('nome', e.target.value)} erro={erros.nome} autoComplete="off" maxLength={60} />
          <Campo
            rotulo="Usuário para entrar"
            value={f.login}
            onChange={(e) => {
              setLoginTocado(true)
              mudar('login', e.target.value.toLowerCase())
            }}
            erro={erros.login}
            mono
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={40}
          />
          <CampoSelecao
            rotulo="Perfil"
            value={f.perfilId}
            onChange={(e) => mudar('perfilId', e.target.value)}
            disabled={principal}
            erro={erros.perfil}
            ajuda={principal ? 'O administrador não muda de perfil' : undefined}
          >
            {dados.perfis.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </CampoSelecao>
          <CampoSelecao rotulo="Loja" value={f.lojaId ?? ''} onChange={(e) => mudar('lojaId', e.target.value || null)}>
            <option value="">As duas lojas</option>
            {dados.lojas.map((l) => (
              <option key={l.id} value={l.id}>
                {l.codigo} · {l.nome}
              </option>
            ))}
          </CampoSelecao>
          <CampoSelecao
            rotulo="Terminal fixo"
            value={f.terminalId ?? ''}
            onChange={(e) => mudar('terminalId', e.target.value || null)}
            erro={erros.terminal}
            ajuda={outroDono ? `Hoje é de ${outroDono.nome}; passa para este usuário` : undefined}
          >
            <option value="">Nenhum</option>
            {terminais.map((t) => (
              <option key={t.id} value={t.id}>
                {f.lojaId ? t.nome : `${t.nome} · ${lojaDoTerminal(t.loja_id)}`}
              </option>
            ))}
          </CampoSelecao>
          <Campo
            rotulo="E-mail (opcional)"
            type="email"
            value={f.email}
            onChange={(e) => mudar('email', e.target.value)}
            erro={erros.email}
            ajuda={usuario?.auth_id ? 'Já entra no sistema com este e-mail' : 'Para entrar no sistema. Sem e-mail, só abre o caixa e autoriza com a senha'}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <Campo
            rotulo="Senha"
            type="password"
            value={f.senha}
            onChange={(e) => mudar('senha', e.target.value)}
            erro={erros.senha}
            ajuda={usuario ? 'Mínimo 6 dígitos. Em branco mantém a atual' : 'Mínimo 6 dígitos'}
            autoComplete="new-password"
          />
          <Campo
            rotulo="Confirmar senha"
            type="password"
            value={f.confirmar}
            onChange={(e) => mudar('confirmar', e.target.value)}
            erro={erros.confirmar}
            autoComplete="new-password"
          />
        </div>

        <div className="flex flex-col gap-1 border-t border-linha pt-4">
          <Chave
            ligada={f.ativo}
            aoMudar={(v) => mudar('ativo', v)}
            desativada={ativoTravado}
            rotulo="Ativo"
            sub={
              principal
                ? 'O administrador não pode ser desativado nem mudar de perfil'
                : caixaAberto && usuario?.ativo
                  ? 'Está com o caixa aberto e não pode ser desativado'
                  : 'Inativo não entra no sistema, não abre caixa e não autoriza'
            }
          />
          {erros.ativo && <p className="text-meta text-erro">{erros.ativo}</p>}
        </div>
      </form>
    </Janela>
  )
}
