/**
 * Executor dos testes de RPC/SQL do PDV (QA-01).
 *
 * Manda cada arquivo `tests/rpc/**\/*.sql` para o Postgres da VPS (ssh + docker exec + psql),
 * sempre dentro de `begin; ... rollback;`. Nada fica gravado no banco.
 *
 *   npm run test:rpc                 todos os arquivos
 *   npm run test:rpc -- BD-04 caixa  só os arquivos cujo caminho contém "BD-04" ou "caixa"
 *   npm run test:rpc -- --verboso    mostra a saída inteira do psql (NOTICE incluído)
 *   npm run test:rpc -- --estrito    "não testável" também reprova a rodada
 *
 * Variáveis: PDV_SSH (smokehousevps), PDV_DB_CONTAINER (apps_supabase-db-1), PDV_DB (postgres),
 * PDV_DB_USER (postgres), PDV_RPC_TEMPO (segundos por comando, 60), PDV_SSH_MUX=0 (sem conexão reaproveitada).
 *
 * Arquivo único e sem import relativo de propósito: o Node roda este .ts direto (remoção de tipos),
 * e os testes unitários (tests/unit/rpc/) importam as funções puras daqui.
 */
import { spawn, spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// ───────────────────────── tipos ─────────────────────────

export type Situacao = 'passou' | 'falhou' | 'nao_testavel'

export interface ResultadoTeste {
  numero: number
  nome: string
  situacao: Situacao
  detalhe: string[]
}

export interface ResultadoTap {
  plano?: number
  testes: ResultadoTeste[]
}

export interface Roteiro {
  texto: string
  /** Linhas do roteiro antes da primeira linha do arquivo (para traduzir "psql:<stdin>:N"). */
  deslocamento: number
}

// ───────────────────── leitura do arquivo ─────────────────────

const META_PERMITIDOS = new Set(['echo', 'qecho', 'warn', 'set', 'unset', 'gset', 'pset', 'if', 'elif', 'else', 'endif'])

/**
 * Tira comentários, strings e corpos entre $$ (troca por espaço, mantém as quebras de linha)
 * e separa os comandos de barra do psql. O que sobra é só código SQL "de fora".
 */
export function separarCodigo(sql: string): { codigo: string; meta: string[]; aberto: string | null } {
  let codigo = ''
  const meta: string[] = []
  let i = 0
  const n = sql.length
  const branco = (s: string) => s.replace(/[^\n]/g, ' ')

  while (i < n) {
    const c = sql[i]
    const prox = sql[i + 1]

    // comentário de linha
    if (c === '-' && prox === '-') {
      const fim = sql.indexOf('\n', i)
      const ate = fim === -1 ? n : fim
      codigo += branco(sql.slice(i, ate))
      i = ate
      continue
    }
    // comentário de bloco (o Postgres aceita aninhado)
    if (c === '/' && prox === '*') {
      let prof = 1
      let j = i + 2
      while (j < n && prof > 0) {
        if (sql[j] === '/' && sql[j + 1] === '*') { prof++; j += 2 }
        else if (sql[j] === '*' && sql[j + 1] === '/') { prof--; j += 2 }
        else j++
      }
      if (prof > 0) return { codigo, meta, aberto: 'comentário /* sem fechar' }
      codigo += branco(sql.slice(i, j))
      i = j
      continue
    }
    // string '...' (E'...' aceita barra invertida)
    if (c === "'") {
      const ehE = i > 0 && /[eE]/.test(sql[i - 1]) && (i < 2 || !/[\w$]/.test(sql[i - 2]))
      let j = i + 1
      let fechou = false
      while (j < n) {
        if (ehE && sql[j] === '\\') { j += 2; continue }
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") { j += 2; continue }
          fechou = true
          j++
          break
        }
        j++
      }
      if (!fechou) return { codigo, meta, aberto: "aspas ' sem fechar" }
      codigo += branco(sql.slice(i, j))
      i = j
      continue
    }
    // identificador "..."
    if (c === '"') {
      let j = i + 1
      let fechou = false
      while (j < n) {
        if (sql[j] === '"') {
          if (sql[j + 1] === '"') { j += 2; continue }
          fechou = true
          j++
          break
        }
        j++
      }
      if (!fechou) return { codigo, meta, aberto: 'aspas " sem fechar' }
      codigo += branco(sql.slice(i, j))
      i = j
      continue
    }
    // $tag$ ... $tag$ (não confundir com $1)
    if (c === '$' && (i === 0 || !/[\w$]/.test(sql[i - 1]))) {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i))
      if (m) {
        const tag = m[0]
        const fim = sql.indexOf(tag, i + tag.length)
        if (fim === -1) return { codigo, meta, aberto: `${tag} sem fechar` }
        codigo += branco(sql.slice(i, fim + tag.length))
        i = fim + tag.length
        continue
      }
    }
    // comando de barra do psql: vai até o fim da linha e encerra o comando SQL anterior (ex.: \gset)
    if (c === '\\') {
      const fim = sql.indexOf('\n', i)
      const ate = fim === -1 ? n : fim
      const nome = /^\\([A-Za-z!?]+|.)/.exec(sql.slice(i, ate))?.[1] ?? ''
      meta.push(nome)
      codigo += ';' + branco(sql.slice(i + 1, ate))
      i = ate
      continue
    }
    codigo += c
    i++
  }
  return { codigo, meta, aberto: null }
}

/** Problemas que impedem mandar o arquivo ao banco. Lista vazia = pode rodar. */
export function verificarArquivo(sql: string): string[] {
  const problemas: string[] = []
  const { codigo, meta, aberto } = separarCodigo(sql)
  if (aberto) return [`arquivo com ${aberto}`]

  for (const m of meta) {
    if (!META_PERMITIDOS.has(m.toLowerCase())) {
      problemas.push(`comando \\${m} do psql não é permitido (só ${[...META_PERMITIDOS].map((x) => '\\' + x).join(' ')})`)
    }
  }
  if (/\bdblink\w*\b/i.test(codigo)) {
    problemas.push('dblink abre outra conexão e grava fora da transação do teste')
  }

  let dentroAtomic = false
  for (const bruto of codigo.split(';')) {
    const palavras = bruto.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (palavras.length === 0) continue
    const [p1, p2] = palavras
    if (dentroAtomic) {
      if (p1 === 'end' && palavras.length === 1) dentroAtomic = false
      continue
    }
    if (p1 === 'create' && /\bbegin\s+atomic\b/.test(palavras.join(' '))) {
      dentroAtomic = true
      continue
    }
    const controle =
      p1 === 'begin' ||
      p1 === 'commit' ||
      p1 === 'end' ||
      p1 === 'abort' ||
      (p1 === 'start' && p2 === 'transaction') ||
      (p1 === 'rollback' && p2 !== 'to') ||
      (p1 === 'prepare' && p2 === 'transaction')
    if (controle) {
      problemas.push(`"${palavras.slice(0, 2).join(' ')}": o executor já abre e desfaz a transação; use savepoint se precisar`)
    }
  }
  return problemas
}

/** Lê as linhas `-- requer: public.agora(), public.vendas` do arquivo. */
export function lerRequisitos(sql: string): string[] {
  const itens: string[] = []
  for (const m of sql.matchAll(/^[ \t]*--[ \t]*requer:[ \t]*(.+)$/gim)) {
    let prof = 0
    let atual = ''
    for (const ch of m[1]) {
      if (ch === '(') prof++
      if (ch === ')') prof--
      if (ch === ',' && prof === 0) {
        if (atual.trim()) itens.push(atual.trim())
        atual = ''
      } else atual += ch
    }
    if (atual.trim()) itens.push(atual.trim())
  }
  return itens
}

const RE_REQUISITO = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?(\([A-Za-z0-9_ ,.[\]"]*\))?$/

export function requisitoValido(item: string): boolean {
  return RE_REQUISITO.test(item)
}

/** Consulta que devolve `item|true` ou `item|false` para cada requisito. */
export function consultaRequisitos(itens: string[]): string {
  const lista = itens.map((x) => `'${x.replace(/'/g, "''")}'`).join(', ')
  return `select r.item || '|' || case
  when position('(' in r.item) > 0 then to_regprocedure(r.item) is not null
  else to_regclass(r.item) is not null or exists (
    select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace, lateral parse_ident(r.item) as id
    where p.proname = id[array_length(id, 1)]
      and ((array_length(id, 1) = 1 and pg_function_is_visible(p.oid)) or (array_length(id, 1) = 2 and s.nspname = id[1])))
end
from unnest(array[${lista}]::text[]) as r(item);`
}

// ───────────────────── roteiro mandado ao psql ─────────────────────

export function usaPgtap(sql: string): boolean {
  return /\b(no_)?plan\s*\(/i.test(separarCodigo(sql).codigo)
}

export function montarRoteiro(sql: string, opcoes: { tempoSegundos?: number } = {}): Roteiro {
  const tempo = opcoes.tempoSegundos ?? 60
  const antes = [
    '\\set ON_ERROR_STOP 1',
    '\\set QUIET 1',
    'begin;',
    `set local statement_timeout = '${tempo}s';`,
    "set local lock_timeout = '15s';",
    `set local idle_in_transaction_session_timeout = '${Math.max(tempo, 60)}s';`,
    'set local plpgsql.check_asserts = on;',
    'set local client_min_messages = warning;',
    // pgTAP existe na imagem mas não está instalado: criado dentro desta transação e desfeito no rollback.
    ...(usaPgtap(sql) ? ['create extension if not exists pgtap with schema extensions;'] : []),
    'set local client_min_messages = notice;',
    "\\echo '#qa-inicio'",
  ]
  const depois = [';', "\\echo '#qa-fim'", 'rollback;', '']
  return { texto: [...antes, sql, ...depois].join('\n'), deslocamento: antes.length }
}

/** Troca "psql:<stdin>:N:" pela linha do próprio arquivo de teste. */
export function traduzirLinhas(saida: string, arquivo: string, deslocamento: number): string {
  return saida.replace(/psql:<stdin>:(\d+):/g, (_, n: string) => {
    const linha = Number(n) - deslocamento
    return linha > 0 ? `${arquivo}:${linha}:` : '(preparação do executor):'
  })
}

// ───────────────────── leitura do resultado ─────────────────────

const RE_TAP = /^(not )?ok (\d+)(?:\s*-\s*(.*?))?\s*(?:#\s*(SKIP|TODO)\b\s*(.*))?$/i

export function interpretarTap(saida: string): ResultadoTap {
  const r: ResultadoTap = { testes: [] }
  let atual: ResultadoTeste | undefined
  for (const linha of saida.split('\n')) {
    const plano = /^1\.\.(\d+)/.exec(linha)
    if (plano) { r.plano = Number(plano[1]); continue }
    const m = RE_TAP.exec(linha)
    if (m) {
      const [, nao, num, desc, diretiva, motivo] = m
      const d = diretiva?.toUpperCase()
      const situacao: Situacao = d === 'SKIP' ? 'nao_testavel' : nao && d !== 'TODO' ? 'falhou' : 'passou'
      atual = { numero: Number(num), nome: (desc ?? '').replace(/\\#/g, '#').trim(), situacao, detalhe: [] }
      if (d === 'SKIP' && motivo) atual.detalhe.push(motivo.trim())
      r.testes.push(atual)
      continue
    }
    if (linha.startsWith('#') && atual && atual.situacao === 'falhou') atual.detalhe.push(linha)
  }
  return r
}

export interface ResultadoArquivo {
  arquivo: string
  situacao: Situacao
  testes: ResultadoTeste[]
  mensagens: string[]
  ms: number
}

/** Junta código de saída, saída e erros do psql num resultado por arquivo. */
export function avaliar(arquivo: string, sql: string, codigoSaida: number | null, saida: string, erros: string): ResultadoArquivo {
  const mensagens: string[] = []
  const tap = interpretarTap(saida)
  const chegouAoFim = saida.split('\n').some((l) => l.trim() === '#qa-fim')
  let testes = tap.testes

  if (testes.length === 0 && tap.plano === undefined) {
    // arquivo sem pgTAP (do $$ ... assert ... $$): um teste só, com o nome da primeira linha de comentário
    const titulo = /^\s*--\s*(.+)$/m.exec(sql)?.[1]?.trim() ?? path.basename(arquivo)
    testes = [{ numero: 1, nome: titulo, situacao: codigoSaida === 0 && chegouAoFim ? 'passou' : 'falhou', detalhe: [] }]
  }
  if (codigoSaida !== 0) mensagens.push(...erros.split('\n').filter((l) => l.trim()))
  else if (!chegouAoFim) mensagens.push('o arquivo não chegou ao fim (marcador #qa-fim ausente)')
  if (tap.plano !== undefined && tap.plano !== tap.testes.length) {
    mensagens.push(`plano dizia ${tap.plano} teste(s), rodaram ${tap.testes.length}`)
  }

  const falhou = codigoSaida !== 0 || !chegouAoFim || mensagens.length > 0 || testes.some((t) => t.situacao === 'falhou')
  const tudoPulado = testes.length > 0 && testes.every((t) => t.situacao === 'nao_testavel')
  return {
    arquivo,
    situacao: falhou ? 'falhou' : tudoPulado ? 'nao_testavel' : 'passou',
    testes,
    mensagens,
    ms: 0,
  }
}

// ───────────────────── execução (ssh) ─────────────────────

const RAIZ_RPC = path.dirname(fileURLToPath(import.meta.url))
const RAIZ_PROJETO = path.resolve(RAIZ_RPC, '..', '..')

function config() {
  const valor = (nome: string, padrao: string) => {
    const v = process.env[nome] ?? padrao
    if (!/^[\w.@-]+$/.test(v)) throw new Error(`${nome} com caractere não permitido: ${v}`)
    return v
  }
  return {
    ssh: valor('PDV_SSH', 'smokehousevps'),
    container: valor('PDV_DB_CONTAINER', 'apps_supabase-db-1'),
    banco: valor('PDV_DB', 'postgres'),
    usuario: valor('PDV_DB_USER', 'postgres'),
    tempo: Number(valor('PDV_RPC_TEMPO', '60')),
    mux: process.env.PDV_SSH_MUX !== '0',
  }
}

type Config = ReturnType<typeof config>

function opcoesSsh(c: Config, controle: string | null): string[] {
  const base = ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15']
  return controle ? [...base, '-o', `ControlPath=${controle}`, '-o', 'ControlMaster=no'] : base
}

function rodarPsql(c: Config, controle: string | null, entrada: string, limiteMs: number) {
  const remoto = `docker exec -i ${c.container} psql -X -q -v ON_ERROR_STOP=1 -U ${c.usuario} -d ${c.banco} -At -f -`
  return new Promise<{ codigo: number | null; saida: string; erros: string }>((resolve) => {
    const p = spawn('ssh', [...opcoesSsh(c, controle), c.ssh, remoto], { stdio: ['pipe', 'pipe', 'pipe'] })
    let saida = ''
    let erros = ''
    const relogio = setTimeout(() => {
      erros += `\nexecutor: passou de ${Math.round(limiteMs / 1000)} s, conexão encerrada (o banco desfaz a transação)`
      p.kill('SIGTERM')
    }, limiteMs)
    p.stdout.on('data', (d) => (saida += d))
    p.stderr.on('data', (d) => (erros += d))
    p.on('close', (codigo) => {
      clearTimeout(relogio)
      resolve({ codigo, saida, erros })
    })
    p.stdin.end(entrada)
  })
}

function abrirConexaoReaproveitada(c: Config): string | null {
  if (!c.mux) return null
  const controle = path.join(tmpdir(), `pdv-qa-ssh-${process.pid}`)
  const r = spawnSync('ssh', ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-o', 'ControlMaster=yes',
    '-o', `ControlPath=${controle}`, '-o', 'ControlPersist=120', '-fN', c.ssh], { stdio: 'ignore', timeout: 30_000 })
  return r.status === 0 ? controle : null
}

function fecharConexaoReaproveitada(c: Config, controle: string | null) {
  if (controle) spawnSync('ssh', ['-o', `ControlPath=${controle}`, '-O', 'exit', c.ssh], { stdio: 'ignore', timeout: 10_000 })
}

function listarArquivos(dir: string): string[] {
  const saida: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('_') || e.name.startsWith('.')) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) saida.push(...listarArquivos(p))
    else if (e.name.endsWith('.sql')) saida.push(p)
  }
  return saida.sort()
}

function imprimir(r: ResultadoArquivo, verboso: boolean, saidaBruta: string) {
  const marca = { passou: 'ok    ', falhou: 'FALHOU', nao_testavel: 'PULADO' } as const
  console.log(`\n${r.arquivo}  (${(r.ms / 1000).toFixed(1)} s)`)
  for (const t of r.testes) {
    console.log(`  ${marca[t.situacao]}  ${t.nome || `teste ${t.numero}`}`)
    for (const d of t.detalhe) console.log(`          ${d}`)
  }
  for (const m of r.mensagens) console.log(`  ! ${m}`)
  if (verboso && saidaBruta.trim()) console.log(saidaBruta.replace(/^/gm, '  | '))
}

async function principal(args: string[]) {
  const verboso = args.includes('--verboso')
  const estrito = args.includes('--estrito')
  const filtros = args.filter((a) => !a.startsWith('--')).map((a) => a.toLowerCase())
  const c = config()

  const arquivos = listarArquivos(RAIZ_RPC)
    .map((abs) => ({ abs, rel: path.relative(RAIZ_PROJETO, abs) }))
    .filter((a) => filtros.length === 0 || filtros.some((f) => a.rel.toLowerCase().includes(f)))
  if (arquivos.length === 0) {
    console.log('Nenhum arquivo .sql encontrado em tests/rpc (com os filtros dados).')
    return 0
  }

  const controle = abrirConexaoReaproveitada(c)
  try {
    // requisitos de todos os arquivos numa consulta só (também confere a conexão)
    const lidos = arquivos.map((a) => ({ ...a, sql: readFileSync(a.abs, 'utf8') }))
    const todos = [...new Set(lidos.flatMap((a) => lerRequisitos(a.sql)))]
    const invalidos = todos.filter((x) => !requisitoValido(x))
    const validos = todos.filter(requisitoValido)
    const consulta = `select 'conectado';\n${validos.length ? consultaRequisitos(validos) : ''}`
    const sonda = await rodarPsql(c, controle, consulta, 60_000)
    if (!sonda.saida.includes('conectado')) {
      console.error(`Sem acesso ao banco (ssh ${c.ssh} → ${c.container}):\n${sonda.erros.trim()}`)
      return 2
    }
    if (sonda.codigo !== 0) {
      console.error(`Erro ao conferir os "-- requer:" dos arquivos:\n${sonda.erros.trim()}`)
      return 2
    }
    const existe = new Map(sonda.saida.split('\n').filter((l) => l.includes('|')).map((l) => {
      const i = l.lastIndexOf('|')
      return [l.slice(0, i), ['t', 'true'].includes(l.slice(i + 1).trim())] as const
    }))

    console.log(`Testes de RPC · ${c.ssh} · ${c.container} · banco ${c.banco} · ${lidos.length} arquivo(s)`)
    const resultados: ResultadoArquivo[] = []
    for (const a of lidos) {
      const inicio = Date.now()
      const problemas = verificarArquivo(a.sql)
      const faltam = lerRequisitos(a.sql).filter((x) => invalidos.includes(x) || !existe.get(x))
      let r: ResultadoArquivo
      let bruta = ''
      if (problemas.length) {
        r = {
          arquivo: a.rel,
          situacao: 'falhou',
          testes: [{ numero: 1, nome: 'arquivo recusado, nada foi mandado ao banco', situacao: 'falhou', detalhe: problemas }],
          mensagens: [],
          ms: 0,
        }
      } else if (faltam.length) {
        const malEscritos = faltam.filter((x) => invalidos.includes(x))
        r = malEscritos.length
          ? {
              arquivo: a.rel,
              situacao: 'falhou',
              testes: [{ numero: 1, nome: `"-- requer:" mal escrito: ${malEscritos.join(', ')}`, situacao: 'falhou', detalhe: [] }],
              mensagens: [],
              ms: 0,
            }
          : {
              arquivo: a.rel,
              situacao: 'nao_testavel',
              testes: [{ numero: 1, nome: `não testável: falta no banco ${faltam.join(', ')}`, situacao: 'nao_testavel', detalhe: [] }],
              mensagens: [],
              ms: 0,
            }
      } else {
        const roteiro = montarRoteiro(a.sql, { tempoSegundos: c.tempo })
        const exec = await rodarPsql(c, controle, roteiro.texto, (c.tempo + 30) * 1000)
        const saida = traduzirLinhas(exec.saida, a.rel, roteiro.deslocamento)
        const erros = traduzirLinhas(exec.erros, a.rel, roteiro.deslocamento)
        r = avaliar(a.rel, a.sql, exec.codigo, saida, erros)
        bruta = [saida, erros].filter(Boolean).join('\n')
      }
      r.ms = Date.now() - inicio
      resultados.push(r)
      imprimir(r, verboso, bruta)
    }

    const testes = resultados.flatMap((r) => r.testes)
    const conta = (s: Situacao) => testes.filter((t) => t.situacao === s).length
    const arquivosFalhos = resultados.filter((r) => r.situacao === 'falhou').length
    console.log(
      `\nRPC: ${conta('passou')} passaram, ${conta('falhou')} falharam, ${conta('nao_testavel')} não testáveis` +
        ` · ${resultados.length} arquivo(s), ${arquivosFalhos} com falha · nada gravado (rollback em todos)`,
    )
    if (arquivosFalhos > 0) return 1
    if (estrito && conta('nao_testavel') > 0) return 1
    return 0
  } finally {
    fecharConexaoReaproveitada(c, controle)
  }
}

const ehPrincipal = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (ehPrincipal) {
  principal(process.argv.slice(2)).then(
    (codigo) => process.exit(codigo),
    (erro) => {
      console.error(erro)
      process.exit(2)
    },
  )
}
