# Sessão no cliente (`@/lib/sessao`)

Dono: `pdv-retaguarda`. Login, usuário, perfil, permissões, loja e terminal para qualquer tela (caixa e HOST). Não precisa de provedor: o estado fica fora do React e o hook lê com `useSyncExternalStore`.

## Uso

```tsx
import { useSessao, temPermissao, ExigeLogin, ExigePermissao } from '@/lib/sessao'

const { sessao, situacao, temPermissao, entrar, sair } = useSessao()
sessao?.usuario.nome           // "Lucas"
sessao?.usuario.perfil.codigo  // 'administrador' | 'gerente' | 'supervisor_caixa' | 'operador_caixa' | 'faturista'
sessao?.loja.sigla             // "PNZ"
sessao?.terminal?.numero       // 1, ou terminal null no navegador sem terminal
temPermissao('caixa.sangria')  // chaves do catálogo public.permissoes; sem chave = true

<ExigeLogin>…</ExigeLogin>                          // sem login: /<app>/entrar?volta=<onde estava>
<ExigePermissao chave="caixa.desfazer_divergencia" senao={null}>…</ExigePermissao>
```

`temPermissao(chave)` solto (fora de componente) lê o estado atual, sem re-render. A permissão no cliente só esconde; quem barra de verdade é a RPC no banco.

## Forma

```ts
Sessao = {
  usuario: { id, nome, login, principal, perfil: { id, codigo, nome, ehAdministrador, autorizaCaixa, limiteDesconto } },
  loja: { id, sigla, nome, uf, cidade },      // loja de trabalho
  lojas: LojaSessao[],                        // as que o usuário vê (uma ou as duas)
  terminal: { id, numero, nome, lojaId, serieNfce } | null,
  permissoes: ReadonlySet<string>,
  agoraServidor: string,                      // hora do banco quando carregou (ISO)
}
situacao: 'carregando' | 'anonimo' | 'erro' | 'pronta'
```

- **Loja**: a do usuário (`usuarios.loja_id`); quem vê as duas fica na escolhida neste aparelho (`trocarLoja(id)`), senão na do terminal, senão na primeira.
- **Terminal**: o deste aparelho (`definirTerminal(id)`, gravado em `localStorage` `smoke.pdv.terminal`; o app instalado ou o caixa definem) se for da loja e estiver ativo; senão o terminal fixo do usuário; senão `null`.
- `entrar({ usuario, senha })`: `usuario` é o login (vira e-mail por `email_do_login`) ou o próprio e-mail. Recusa com `ErroSessao` (`codigo` + mensagem pronta para a tela). Usuário sem cadastro ou inativo no banco sai do Auth.
- `sair()`: só neste aparelho (`signOut({ scope: 'local' })`), o terminal ao lado continua logado.
- `recarregar()`: relê usuário e permissões (ex.: depois de salvar permissões em H19).
- `registrarAcesso(tela, 'entrar' | 'sair' | 'tela')`: log de acessos do HOST (a moldura do HOST já grava cada tela).

## Senha de outro usuário (D09): `useAutorizacao`

Fluxo único para toda ação sensível: quem tem a permissão passa direto; quem não tem digita a senha de quem tem, e a gravação é repetida com o token de uso único (2 minutos). Quem fez e quem autorizou ficam em `autorizacoes` (o banco grava).

```tsx
import { useAutorizacao, autorizacaoCancelada } from '@/lib/sessao'

const aut = useAutorizacao({ lojaId: sessao?.loja.id })      // opções: fonte (testes), lojaId, detalhe

async function cancelarVenda() {
  try {
    await aut.executar('venda.cancelar_finalizada', `Cancelar o DAV ${numero}`, (token) =>
      cancelarVendaFinalizada({ p_venda_id, p_motivo, p_token: token ?? undefined }),
    )
  } catch (e) {
    if (autorizacaoCancelada(e)) return                      // fechou a janela da senha (Esc): não é erro
    mostrar(e.message)
  }
}

// Várias RPCs num Salvar, uma senha só (cada RPC recebe um token novo):
await aut.lote(async () => {
  for (const p of perfis) await aut.executar('usuarios.gerenciar', `Perfil ${p.nome}`, (t) => salvarPermissoesPerfil({ ..., p_token: t ?? undefined }))
})

return <>{/* tela */}{aut.janela}</>
```

- `executar(acao, motivo, gravar)`: chama `gravar(null)`; se o banco recusa com `senha_supervisor` ou `senha_administrador`, abre `SenhaSupervisor` (título conforme a recusa) com a lista de `autorizadores(acao, lojaId)`, confere com `autorizar(...)` e chama `gravar(token)`. A chave que vem no `detail` do erro prevalece sobre `acao`. Senha errada fica na janela ("Senha incorreta"); outros erros sobem.
- `lote(fn)`: a senha confirmada vale só dentro do lote (cada RPC pede um token novo, com a permissão que veio no `detail` da primeira recusa) e é esquecida no fim, só em memória. Fora de lote nada fica guardado: cada `executar` recusado pelo banco pede a senha de novo.
- `autorizacaoCancelada(e)` / `AUTORIZACAO_CANCELADA`: Esc na janela rejeita com `ErroRpc('cancelado')`.
- `pedeSenha(e)`: o erro é pedido de senha.
- Testes: `useAutorizacao({ fonte: { autorizadores, autorizar } })` (exemplo em `autorizacao.test.tsx`; a H19 usa a fonte em memória dela).

## Banco

Usa `public.minha_sessao()`, `public.email_do_login(p_login)` (anon), `public.registrar_acesso(p_tela, p_acao)`, `public.agora()` e leitura de `lojas` e `terminais` (RLS). Chamadas em `stub-rpc.ts` até os wrappers de `src/lib/rpc/` existirem.

## Testes

```ts
import { definirSessaoTeste } from '@/lib/sessao/testes'
definirSessaoTeste({ perfil: 'operador_caixa', permissoes: ['caixa.vender'], terminal: TERMINAL_01 })
definirSessaoTeste({ situacao: 'anonimo' })
```

Para exercitar login de verdade com o Auth falso: `criarSupabaseFalso()` de `supabase-falso.ts` (exemplo em `sessao.test.tsx`).
