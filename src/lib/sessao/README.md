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

## Banco

Usa `public.minha_sessao()`, `public.email_do_login(p_login)` (anon), `public.registrar_acesso(p_tela, p_acao)`, `public.agora()` e leitura de `lojas` e `terminais` (RLS). Chamadas em `stub-rpc.ts` até os wrappers de `src/lib/rpc/` existirem.

## Testes

```ts
import { definirSessaoTeste } from '@/lib/sessao/testes'
definirSessaoTeste({ perfil: 'operador_caixa', permissoes: ['caixa.vender'], terminal: TERMINAL_01 })
definirSessaoTeste({ situacao: 'anonimo' })
```

Para exercitar login de verdade com o Auth falso: `criarSupabaseFalso()` de `supabase-falso.ts` (exemplo em `sessao.test.tsx`).
