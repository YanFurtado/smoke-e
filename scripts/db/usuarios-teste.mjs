#!/usr/bin/env node
// Usuários de teste (BD-08): gera e anota as senhas em supabase/seed/usuarios-teste.md (padrão).
// O seed (scripts/db/semear.sh) grava essas senhas como senha local (bcrypt) em public.usuarios: elas já valem
// para Abrir caixa e Senha do supervisor. Para ENTRAR no sistema, cada usuário precisa de conta no Auth:
//
//   node scripts/db/usuarios-teste.mjs --criar-no-auth
//
// cria as contas pela API de administração do GoTrue (o cadastro público está fechado) e liga auth_id.
// Esse modo roda na VPS, por ssh, lendo a service role do .env do Supabase lá mesmo (a chave não sai do servidor).
// Precisa da autorização do dono da VPS. Os e-mails terminam em @teste.smokehouse.local e limpar.sql apaga só esses.

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { randomInt } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SSH_HOST = process.env.SSH_HOST || 'smokehousevps'
const ENV_REMOTO = '/etc/easypanel/projects/apps/supabase/code/supabase/code/.env'
const criarNoAuth = process.argv.includes('--criar-no-auth')

// login, nome, perfil, loja, terminal — o seed usa estes mesmos logins.
export const USUARIOS = [
  ['admin.teste', 'Admin Teste', 'Administrador', null, null],
  ['gerente', 'Gerente Teste', 'Gerente', null, null],
  ['arthur', 'Arthur', 'Operador de caixa', 'PNZ', 1],
  ['ana', 'Ana', 'Operador de caixa', 'PNZ', 2],
  ['bruno', 'Bruno', 'Supervisor de caixa', 'PNZ', null],
  ['faturista', 'Fátima', 'Faturista', 'PNZ', null],
  ['beatriz', 'Beatriz', 'Operador de caixa', 'LEM', 1],
  ['diego', 'Diego', 'Operador de caixa', 'LEM', 2],
  ['sofia', 'Sofia', 'Supervisor de caixa', 'LEM', null],
]
export const COLABORADORES = [
  ['carla', 'Carla', 'PNZ'],
  ['joao', 'João', 'PNZ'],
  ['bia', 'Bia', 'LEM'],
]

const arquivo = join(raiz, 'supabase', 'seed', 'usuarios-teste.md')
const anotadas = {}
if (existsSync(arquivo)) {
  for (const linha of readFileSync(arquivo, 'utf8').split('\n')) {
    const m = linha.match(/^\| `([^`]+)` \|.*\| `[^`]+@teste\.smokehouse\.local` \| `(\d+)` \|/)
    if (m) anotadas[m[1]] = m[2]
    const c = linha.match(/^\| colaborador `([^`]+)` \|.*\| `(\d+)` \|/)
    if (c) anotadas['pin:' + c[1]] = c[2]
  }
}

function psql(sql) {
  return execFileSync('ssh', [SSH_HOST, 'docker exec -i apps_supabase-db-1 psql -U postgres -d postgres -At -X'], { input: sql }).toString().trim()
}

const linhas = []
for (const [login, nome, perfil, loja, terminal] of USUARIOS) {
  const email = `${login}@teste.smokehouse.local`
  const senha = anotadas[login] ?? String(randomInt(100000, 999999))
  if (criarNoAuth) {
    const existe = psql(`select count(*) from auth.users where lower(email) = '${email}'`) !== '0'
    if (!existe) {
      const cmd = `K=$(grep '^SERVICE_ROLE_KEY=' ${ENV_REMOTO} | cut -d= -f2-); U=$(grep '^SUPABASE_PUBLIC_URL=' ${ENV_REMOTO} | cut -d= -f2-); ` +
        `curl -s -o /dev/null -w '%{http_code}' -X POST "$U/auth/v1/admin/users" -H "apikey: $K" -H "Authorization: Bearer $K" ` +
        `-H 'Content-Type: application/json' --data-binary @-`
      const status = execFileSync('ssh', [SSH_HOST, cmd], {
        input: JSON.stringify({ email, password: senha, email_confirm: true, user_metadata: { name: nome, teste: true } }),
      }).toString().trim()
      if (!/^2/.test(status)) throw new Error(`${login}: GoTrue respondeu ${status}`)
      console.log(`criado no Auth: ${email}`)
    }
    psql(`update public.usuarios set auth_id = (select id from auth.users where lower(email) = '${email}') where lower(login) = '${login}'`)
  }
  linhas.push(`| \`${login}\` | ${nome} | ${perfil} | ${loja ?? 'as duas'}${terminal ? ` · Terminal 0${terminal}` : ''} | \`${email}\` | \`${senha}\` |`)
}
const pins = COLABORADORES.map(([slug, nome, loja]) => `| colaborador \`${slug}\` | ${nome} | ${loja} | \`${anotadas['pin:' + slug] ?? String(randomInt(1000, 9999))}\` |`)

writeFileSync(
  arquivo,
  `# Usuários de teste (BD-08)

Ambiente de teste do próprio projeto, no Supabase da VPS. **Não são usuários reais** e somem com \`supabase/seed/limpar.sql\`.
Senhas aleatórias de 6 dígitos (o GoTrue exige no mínimo 6), geradas por \`scripts/db/usuarios-teste.mjs\`.
O administrador principal (\`direcaosmokehouse@gmail.com\`) não está aqui e não é tocado pelos dados de teste.

- **Abrir caixa e Senha do supervisor**: já valem (o seed grava a senha local de cada um).
- **Entrar no sistema (H01)**: precisa da conta no Auth. Enquanto ela não existe, entre com o administrador principal e use a senha
  do operador no Abrir caixa. Para criar as contas: \`node scripts/db/usuarios-teste.mjs --criar-no-auth\` (usa a service role na VPS;
  precisa da autorização do dono da VPS).

| Login | Nome | Perfil | Loja | E-mail | Senha |
|---|---|---|---|---|---|
${linhas.join('\n')}

## Colaboradores do e-commerce (PIN)

| Colaborador | Nome | Loja | PIN |
|---|---|---|---|
${pins.join('\n')}
`,
)
console.log(`Senhas anotadas em ${arquivo.slice(raiz.length + 1)}${criarNoAuth ? ' (contas no Auth conferidas)' : ''}`)
