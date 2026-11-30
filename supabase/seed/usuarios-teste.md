# Usuários de teste (BD-08)

Ambiente de teste do próprio projeto, no Supabase da VPS. **Não são usuários reais** e somem com `supabase/seed/limpar.sql`.
Senhas aleatórias de 6 dígitos (o GoTrue exige no mínimo 6), geradas por `scripts/db/usuarios-teste.mjs`.
O administrador principal (`direcaosmokehouse@gmail.com`) não está aqui e não é tocado pelos dados de teste.

- **Abrir caixa e Senha do supervisor**: já valem (o seed grava a senha local de cada um).
- **Entrar no sistema (H01)**: precisa da conta no Auth. Enquanto ela não existe, entre com o administrador principal e use a senha
  do operador no Abrir caixa. Para criar as contas: `node scripts/db/usuarios-teste.mjs --criar-no-auth` (usa a service role na VPS;
  precisa da autorização do dono da VPS).

| Login | Nome | Perfil | Loja | E-mail | Senha |
|---|---|---|---|---|---|
| `admin.teste` | Admin Teste | Administrador | as duas | `admin.teste@teste.smokehouse.local` | `403045` |
| `gerente` | Gerente Teste | Gerente | as duas | `gerente@teste.smokehouse.local` | `976018` |
| `arthur` | Arthur | Operador de caixa | PNZ · Terminal 01 | `arthur@teste.smokehouse.local` | `791400` |
| `ana` | Ana | Operador de caixa | PNZ · Terminal 02 | `ana@teste.smokehouse.local` | `574906` |
| `bruno` | Bruno | Supervisor de caixa | PNZ | `bruno@teste.smokehouse.local` | `567742` |
| `faturista` | Fátima | Faturista | PNZ | `faturista@teste.smokehouse.local` | `935814` |
| `beatriz` | Beatriz | Operador de caixa | LEM · Terminal 01 | `beatriz@teste.smokehouse.local` | `938529` |
| `diego` | Diego | Operador de caixa | LEM · Terminal 02 | `diego@teste.smokehouse.local` | `424828` |
| `sofia` | Sofia | Supervisor de caixa | LEM | `sofia@teste.smokehouse.local` | `447803` |

## Colaboradores do e-commerce (PIN)

| Colaborador | Nome | Loja | PIN |
|---|---|---|---|
| colaborador `carla` | Carla | PNZ | `4066` |
| colaborador `joao` | João | PNZ | `5820` |
| colaborador `bia` | Bia | LEM | `4005` |
