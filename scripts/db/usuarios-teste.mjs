#!/usr/bin/env node
// Cria no Auth da VPS os usuários de teste (BD-08), pelo cadastro público do GoTrue (chave anon do .env.local).
// Grava login, e-mail e senha em supabase/seed/usuarios-teste.md. Idempotente: quem já existe fica com a senha anotada.
// Os e-mails terminam em @teste.smokehouse.local; supabase/seed/limpar.sql apaga só esses (nunca o administrador principal).
//
// Uso: node scripts/db/usuarios-teste.mjs

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const env = Object.fromEntries(
  readFileSync(join(raiz, '.env.local'), 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const URL_BASE = env.VITE_SUPABASE_URL
const ANON = env.VITE_SUPABASE_ANON_KEY
if (!URL_BASE || !ANON) throw new Error('Faltam VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env.local')

// login, nome, perfil, loja, terminal (número) — o seed (supabase/seed/0001_dados_teste.sql) usa estes mesmos logins.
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
    const m = linha.match(/^\| `([^`]+)` \| [^|]+\| [^|]+\| [^|]+\| `([^`]+)` \| `(\d+)` \|/)
    if (m) anotadas[m[1]] = m[3]
    const c = linha.match(/^\| colaborador `([^`]+)` \| [^|]+\| [^|]+\| `(\d+)` \|/)
    if (c) anotadas['pin:' + c[1]] = c[2]
  }
}

const senha = () => String(randomInt(100000, 999999))
const linhas = []
for (const [login, nome, perfil, loja, terminal] of USUARIOS) {
  const email = `${login}@teste.smokehouse.local`
  let pwd = anotadas[login] ?? senha()
  const r = await fetch(`${URL_BASE}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: pwd, data: { name: nome } }),
  })
  const corpo = await r.json().catch(() => ({}))
  if (!r.ok) {
    const msg = corpo.msg || corpo.message || corpo.error_description || JSON.stringify(corpo)
    if (!/already|registered|exists/i.test(msg)) throw new Error(`${login}: ${r.status} ${msg}`)
    if (!anotadas[login]) throw new Error(`${login} já existe no Auth, mas a senha não está anotada em usuarios-teste.md`)
    console.log(`já existia: ${email}`)
  } else {
    console.log(`criado: ${email}`)
  }
  linhas.push(`| \`${login}\` | ${nome} | ${perfil} | ${loja ?? 'as duas'}${terminal ? ` · Terminal 0${terminal}` : ''} | \`${email}\` | \`${pwd}\` |`)
}
const pins = COLABORADORES.map(([slug, nome, loja]) => {
  const pin = anotadas['pin:' + slug] ?? String(randomInt(1000, 9999))
  return `| colaborador \`${slug}\` | ${nome} | ${loja} | \`${pin}\` |`
})

writeFileSync(
  arquivo,
  `# Usuários de teste (BD-08)

Ambiente de teste do próprio projeto, no Supabase da VPS. **Não são usuários reais** e somem com \`supabase/seed/limpar.sql\`.
Gerado por \`scripts/db/usuarios-teste.mjs\` (senhas aleatórias de 6 dígitos; o GoTrue exige no mínimo 6).
A senha serve para entrar (H01) e é a mesma conferida no Abrir caixa e na Senha do supervisor.
O administrador principal (\`direcaosmokehouse@gmail.com\`) não está aqui e não é tocado pelos dados de teste.

| Login | Nome | Perfil | Loja | E-mail | Senha |
|---|---|---|---|---|---|
${linhas.join('\n')}

## Colaboradores do e-commerce (PIN)

| Colaborador | Nome | Loja | PIN |
|---|---|---|---|
${pins.join('\n')}
`,
)
console.log(`Anotado em ${arquivo.slice(raiz.length + 1)}`)
