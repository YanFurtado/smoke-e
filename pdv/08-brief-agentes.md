# Brief comum dos agentes de tela

Leia antes de codar: `src/README.md` (convenções), a sua definição em `.claude/agents/`, o cartão em `pdv/tarefas/`, a tela em `pdv/03-telas.md`, as prévias em `pdv/design/figcraft/previas/<código>_*.jpg` (Loja: `smokehouse-ecommerce/design/figcraft/previas/`), `pdv/00-escopo-e-decisoes.md`, `src/lib/rpc/README.md`, `src/lib/sessao/README.md` e `tests/README.md`.

1. **Worktree.** Trabalhe só no seu. Um branch `tela/<código>` por tela: `git checkout -B tela/<código> integracao`. Commits frequentes, só nele. Nunca push, nunca merge em `integracao`, nunca `git stash` (a pilha é compartilhada entre os worktrees).
2. **Preparo.** `ln -s /Users/jeanlsg/Documents/github/smoke-e/node_modules node_modules` e `cp /Users/jeanlsg/Documents/github/smoke-e/.env.local .env.local`. Use `git add` com caminhos explícitos (o link não entra no commit).
3. **Banco.** Regra de dinheiro, estoque, numeração ou senha é RPC. Não altere `supabase/` nem rode SQL de escrita na VPS. RPC que falta: stub tipado na pasta da tela e pedido no relatório.
4. **Dinheiro.** Conta em centavos inteiros. Toda gravação usa trava síncrona contra duplo envio e `p_uuid_local` quando a RPC aceita: o mesmo uuid nas novas tentativas da mesma operação. Depois de resposta perdida, releia o banco antes de afirmar qualquer coisa. Nunca a data do computador.
5. **Senha.** `useAutorizacao` de `@/lib/sessao`; a senha só fica guardada dentro de `lote()`.
6. **Pasta.** Edite só a pasta da sua tela (e o encaixe pedido). Componente novo: local, com `// promover`.
7. **Entrega.** Testes da tela, capturas em 390/1180/1440, `git merge --no-edit integracao`, `npm run typecheck`, testes das suas pastas e um `npm test -- --maxWorkers=3` no fim. Relatório curto em português: branch e último commit, o que fez, o que ficou de fora, pedidos de contrato, testes que rodaram de verdade. O que não rodou, diga que não rodou. A entrega passa por revisão antes de entrar.
