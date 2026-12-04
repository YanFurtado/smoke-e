/**
 * BD-09 · concorrência real nas tentativas de senha e na idempotência dos movimentos do caixa, no banco `pdv_teste`.
 *
 *   npm run test:rpc:senha                    tudo
 *   npm run test:rpc:senha -- autorizar       só o autorizar (mesmo par, mesmo solicitante em alvos diferentes, teto por alvo)
 *   npm run test:rpc:senha -- colaborador     só o colaborador_entrar (PIN)
 *   npm run test:rpc:senha -- movimentos      só sangria, suprimento e crédito com o mesmo p_uuid_local em várias sessões
 *   npm run test:rpc:senha -- --estrito       "não testável" (sem pdv_teste ou sem a migração 1000/1010) também reprova
 *
 * Por que não é um arquivo .sql do `npm run test:rpc`: o executor roda cada arquivo numa transação desfeita no fim e numa conexão só.
 * Aqui são várias conexões ao mesmo tempo e o COMMIT de cada tentativa é de verdade, senão uma sessão não enxerga a outra
 * (é exatamente a corrida que o advisory lock fecha). Por isso só roda em banco de teste isolado (recusa `postgres`).
 * O teste cria os próprios usuários, colaborador e cliente (login bd09-<sufixo>-...), e apaga tudo no fim, mesmo se falhar.
 *
 * Variáveis: PDV_SSH (smokehousevps), PDV_DB_CONTAINER (apps_supabase-db-1), PDV_DB (pdv_teste), PDV_DB_USER (postgres).
 * Código de saída: 0 passou (ou não testável sem --estrito), 1 falhou, 2 não alcançou o banco / banco recusado.
 *
 * Arquivo único e sem import relativo: o Node roda este .ts direto (remoção de tipos). A infraestrutura de largada simultânea
 * (lock de largada + sessões psql por ssh) é a mesma do BD-04.
 */
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'

// ───────────────────────── configuração ─────────────────────────

function valor(nome: string, padrao: string): string {
  const v = process.env[nome] ?? padrao
  if (!/^[\w.@-]+$/.test(v)) throw new Error(`${nome} com caractere não permitido: ${v}`)
  return v
}

const cfg = {
  ssh: valor('PDV_SSH', 'smokehousevps'),
  container: valor('PDV_DB_CONTAINER', 'apps_supabase-db-1'),
  banco: valor('PDV_DB', 'pdv_teste'),
  usuario: valor('PDV_DB_USER', 'postgres'),
}

const CHAVE_LARGADA = 777009
const SENHA_CERTA = '654321'
const SENHA_ERRADA = '000000'
const SUFIXO = randomUUID().replace(/-/g, '').slice(0, 8)

// ───────────────────────── psql por ssh ─────────────────────────

interface SaidaPsql {
  codigo: number | null
  saida: string
  erros: string
}

function abrirPsql(entrada: string | null, limiteMs: number) {
  const remoto = `docker exec -i ${cfg.container} psql -X -q -v ON_ERROR_STOP=1 -At -F '|' -U ${cfg.usuario} -d ${cfg.banco} -f -`
  const p = spawn('ssh', ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', cfg.ssh, remoto], { stdio: ['pipe', 'pipe', 'pipe'] })
  let saida = ''
  let erros = ''
  const relogio = setTimeout(() => {
    erros += `\nexecutor: passou de ${Math.round(limiteMs / 1000)} s, conexão encerrada`
    p.kill('SIGTERM')
  }, limiteMs)
  p.stdout.on('data', (d) => (saida += d))
  p.stderr.on('data', (d) => (erros += d))
  const fim = new Promise<SaidaPsql>((resolve) => {
    p.on('close', (codigo) => {
      clearTimeout(relogio)
      resolve({ codigo, saida, erros })
    })
  })
  if (entrada !== null) p.stdin.end(entrada)
  return { p, fim, lerSaida: () => saida }
}

function psql(sql: string, limiteMs = 120_000): Promise<SaidaPsql> {
  return abrirPsql(sql, limiteMs).fim
}

function linhas(s: string): string[][] {
  return s.split('\n').filter((l) => l.trim() !== '').map((l) => l.split('|'))
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`

async function consulta(sql: string): Promise<string[][]> {
  const r = await psql(sql)
  if (r.codigo !== 0) throw new Error(r.erros)
  return linhas(r.saida)
}

// ───────────────────────── relatório (TAP) ─────────────────────────

let numeroTeste = 0
let falhas = 0

function afirmar(passou: boolean, nome: string, detalhe: string[] = []) {
  numeroTeste += 1
  if (!passou) falhas += 1
  console.log(`${passou ? 'ok' : 'not ok'} ${numeroTeste} - ${nome}`)
  if (!passou) for (const d of detalhe) console.log(`#   ${d}`)
}

// ───────────────────────── sessões concorrentes ─────────────────────────

interface Sessao {
  nome: string
  /** sub do JWT simulado (usuarios.auth_id); vazio = sessão anônima */
  auth: string
  iteracoes: number
  /** corpo plpgsql de UMA tentativa. Uma exceção conta em `erros` (pelo HINT, ou a mensagem) e é desfeita; sem exceção conta em `ok` */
  corpo: string
}

interface ResultadoSessao {
  nome: string
  ok: number
  falhas: number
  erros: Record<string, number>
  inicio: number
  fim: number
  saidaPsql: SaidaPsql
}

function sqlSessao(s: Sessao): string {
  const claims = s.auth ? `select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: s.auth, role: 'authenticated' }))}, false);` : ''
  return `
select pg_advisory_lock_shared(${CHAVE_LARGADA});
select pg_advisory_unlock_shared(${CHAVE_LARGADA});
${claims}
do $$
declare
  i int; ok int := 0; falhas int := 0; erros jsonb := '{}'; msg text; dica text;
  inicio numeric := extract(epoch from clock_timestamp()) * 1000;
begin
  for i in 1..${s.iteracoes} loop
    begin
      ${s.corpo}
      ok := ok + 1;
    exception when others then
      falhas := falhas + 1;
      get stacked diagnostics msg = message_text, dica = pg_exception_hint;
      msg := coalesce(nullif(dica, ''), msg);
      erros := jsonb_set(erros, array[msg], to_jsonb(coalesce((erros ->> msg)::int, 0) + 1));
    end;
    commit;
  end loop;
  raise notice 'RESULTADO %', jsonb_build_object('ok', ok, 'falhas', falhas, 'erros', erros, 'inicio', inicio,
    'fim', extract(epoch from clock_timestamp()) * 1000);
end $$;
`
}

/** Larga todas as sessões juntas: o coordenador segura um advisory lock exclusivo; cada sessão pede o mesmo lock (compartilhado) e espera. */
async function rodarSessoes(sessoes: Sessao[]): Promise<ResultadoSessao[]> {
  const coord = abrirPsql(null, 600_000)
  coord.p.stdin.write(`select pg_advisory_lock(${CHAVE_LARGADA});\nselect 'travado';\n`)
  for (let t = 0; t < 100 && !coord.lerSaida().includes('travado'); t++) await new Promise((r) => setTimeout(r, 200))
  if (!coord.lerSaida().includes('travado')) throw new Error('o coordenador não conseguiu o lock de largada')

  const rodando = sessoes.map((s) => ({ s, ...abrirPsql(sqlSessao(s), 600_000) }))
  let esperando = 0
  for (let t = 0; t < 120 && esperando < sessoes.length; t++) {
    const r = await psql(`select count(*) from pg_locks where locktype = 'advisory' and objid = ${CHAVE_LARGADA} and not granted;`, 30_000)
    esperando = Number(linhas(r.saida)[0]?.[0] ?? 0)
    if (esperando < sessoes.length) await new Promise((r2) => setTimeout(r2, 300))
  }
  coord.p.stdin.end(`select pg_advisory_unlock(${CHAVE_LARGADA});\n`)
  await coord.fim

  const fins = await Promise.all(rodando.map((r) => r.fim))
  return rodando.map((r, i) => {
    const m = /NOTICE:\s+RESULTADO (\{.*\})/.exec(fins[i].erros)
    const j = m ? JSON.parse(m[1]) : { ok: 0, falhas: 0, erros: {}, inicio: 0, fim: 0 }
    return { nome: r.s.nome, ok: j.ok, falhas: j.falhas, erros: m ? j.erros : { 'sessão sem resultado': 1 }, inicio: j.inicio, fim: j.fim, saidaPsql: fins[i] }
  })
}

function sobreposicao(rs: ResultadoSessao[]): number {
  return Math.min(...rs.map((r) => r.fim)) - Math.max(...rs.map((r) => r.inicio))
}

function somaErros(rs: ResultadoSessao[]): Record<string, number> {
  const todos: Record<string, number> = {}
  for (const r of rs) for (const [k, v] of Object.entries(r.erros)) todos[k] = (todos[k] ?? 0) + v
  return todos
}

function detalheErros(rs: ResultadoSessao[]): string[] {
  const extras = rs.filter((r) => r.saidaPsql.codigo !== 0).map((r) => `${r.nome}: ${r.saidaPsql.erros.split('\n').filter((l) => /ERROR|executor/.test(l)).join(' / ')}`)
  return [...Object.entries(somaErros(rs)).map(([k, v]) => `${v} × ${k}`), ...extras]
}

// ───────────────────────── dados do teste (criados e apagados aqui) ─────────────────────────

interface Usuario { login: string; id: string; auth: string }

async function criarUsuarios(perfil: string, prefixo: string, n: number): Promise<Usuario[]> {
  const nomes = Array.from({ length: n }, (_, i) => `${prefixo}${i + 1}`)
  const r = await consulta(`
    insert into public.usuarios (auth_id, nome, login, perfil_id, loja_id, senha_hash)
    select gen_random_uuid(), 'BD09 ${SUFIXO} ' || n, 'bd09-${SUFIXO}-' || n, (select id from public.perfis where codigo = ${q(perfil)}),
           (select id from public.lojas where codigo = 'PNZ'), extensions.crypt(${q(SENHA_CERTA)}, extensions.gen_salt('bf'))
    from unnest(array[${nomes.map(q).join(', ')}]) n
    returning login, id, auth_id;`)
  return r.map(([login, id, auth]) => ({ login, id, auth })).sort((a, b) => a.login.localeCompare(b.login))
}

async function limpar() {
  const r = await psql(`
    delete from public.autorizacao_tokens where solicitante_id in (select id from public.usuarios where login like 'bd09-${SUFIXO}-%');
    delete from public.autorizacoes where motivo like 'BD-09 ${SUFIXO}%';
    delete from public.credito_movimentos where cliente_id in (select id from public.clientes where nome = 'BD09 ${SUFIXO}');
    delete from public.lancamentos where origem_tabela = 'movimentos_caixa' and origem_id in (select id from public.movimentos_caixa where justificativa like 'BD-09 ${SUFIXO}%');
    delete from public.movimentos_caixa where justificativa like 'BD-09 ${SUFIXO}%';
    delete from public.clientes where nome = 'BD09 ${SUFIXO}';
    delete from public.colaboradores where slug = 'bd09-${SUFIXO}';
    delete from public.usuarios where login like 'bd09-${SUFIXO}-%';`)
  if (r.codigo !== 0) console.error(`# limpeza incompleta: ${r.erros.trim()}`)
}

const autorizarCorpo = (alvo: string, senha = SENHA_ERRADA) =>
  `perform public.autorizar('venda.cancelar_finalizada', ${q(alvo)}::uuid, ${q(senha)}, 'BD-09 ${SUFIXO}');`

async function tentativas(filtro: string): Promise<{ erradas: number; certas: number }> {
  const [l] = await consulta(`select count(*) filter (where not ok), count(*) filter (where ok) from public.tentativas_senha t where ${filtro};`)
  return { erradas: Number(l[0]), certas: Number(l[1]) }
}

// ───────────────────────── cenário 1: autorizar ─────────────────────────

async function cenarioAutorizar() {
  console.log('\n# BD-09 · autorizar: tentativas simultâneas contra o limite')
  const sol = await criarUsuarios('operador_caixa', 's', 9)
  const alvos = await criarUsuarios('supervisor_caixa', 'a', 3)

  // A · um solicitante, um alvo: 8 sessões × 3 tentativas erradas ao mesmo tempo
  const a = await rodarSessoes(Array.from({ length: 8 }, (_, i) => ({ nome: `A${i + 1}`, auth: sol[0].auth, iteracoes: 3, corpo: autorizarCorpo(alvos[0].id) })))
  const ea = somaErros(a)
  const ta = await tentativas(`t.solicitante_id = ${q(sol[0].id)} and t.alvo_id = ${q(alvos[0].id)}`)
  afirmar(sobreposicao(a) > 0, `BD-09 · as 8 sessões rodaram ao mesmo tempo (sobreposição de ${Math.round(sobreposicao(a))} ms)`, a.map((r) => `${r.nome}: ${Math.round(r.fim - r.inicio)} ms`))
  afirmar(ta.erradas === 5, `BD-09 · 24 tentativas simultâneas do mesmo par: exatamente 5 erros gravados (nem 6, nem 7)`, [`gravados ${ta.erradas}`, ...detalheErros(a)])
  afirmar(a.reduce((x, r) => x + r.ok, 0) === 5 && ea.muitas_tentativas === 19, 'BD-09 · as outras 19 recebem muitas_tentativas e as 5 primeiras, senha incorreta (null)', detalheErros(a))

  // B · um solicitante espalhando em 3 alvos: 3 sessões por alvo, 2 tentativas cada (18 no total); o limite do solicitante é 10
  const b = await rodarSessoes(alvos.flatMap((alvo, k) => [0, 1, 2].map((i) => ({ nome: `B${k + 1}${i + 1}`, auth: sol[1].auth, iteracoes: 2, corpo: autorizarCorpo(alvo.id) }))))
  const tb = await tentativas(`t.solicitante_id = ${q(sol[1].id)}`)
  afirmar(tb.erradas === 10, 'BD-09 · espalhar 18 tentativas simultâneas por 3 alvos: exatamente 10 erros gravados (limite do solicitante)', [`gravados ${tb.erradas}`, ...detalheErros(b)])
  const porAlvo = await consulta(`select alvo_id, count(*) from public.tentativas_senha t where t.solicitante_id = ${q(sol[1].id)} group by 1;`)
  afirmar(porAlvo.every(([, n]) => Number(n) <= 5), 'BD-09 · e nenhum alvo passou de 5 erros do mesmo solicitante', porAlvo.map(([alvo, n]) => `${alvo}: ${n}`))

  // C · vários solicitantes contra o mesmo alvo: o teto por alvo (30) segura a soma
  const solC = sol.slice(2, 9)
  const c = await rodarSessoes(solC.map((s, i) => ({ nome: `C${i + 1}`, auth: s.auth, iteracoes: 6, corpo: autorizarCorpo(alvos[2].id) })))
  const tc = await tentativas(`t.alvo_id = ${q(alvos[2].id)}`)
  const porPar = await consulta(`select solicitante_id, count(*) from public.tentativas_senha t where t.alvo_id = ${q(alvos[2].id)} group by 1;`)
  afirmar(porPar.every(([, n]) => Number(n) <= 5), 'BD-09 · 7 solicitantes × 6 tentativas simultâneas: nenhum par passou de 5 erros', porPar.map(([s, n]) => `${s}: ${n}`))
  afirmar(tc.erradas >= 30 && tc.erradas <= 30 + solC.length, `BD-09 · o teto por alvo segura a soma: entre 30 e ${30 + solC.length} erros gravados (30 + no máximo um por solicitante que ainda não tinha errado), e não os 35 que os limites dos pares permitiriam`, [`gravados ${tc.erradas}`, ...detalheErros(c)])

  // D · depois de tudo isso, um solicitante limpo ainda autoriza com o alvo do teto (o alvo não saiu do ar para todos) e o bloqueado não confere a senha
  const d = await rodarSessoes([{ nome: 'D1', auth: sol[8].auth, iteracoes: 1, corpo: autorizarCorpo(alvos[0].id, SENHA_CERTA) }])
  const e = await rodarSessoes([{ nome: 'D2', auth: sol[0].auth, iteracoes: 1, corpo: autorizarCorpo(alvos[0].id, SENHA_CERTA) }])
  afirmar(e[0].erros.muitas_tentativas === 1, 'BD-09 · o par bloqueado recebe muitas_tentativas mesmo com a senha certa', detalheErros(e))
  const certasDoBloqueado = await tentativas(`t.solicitante_id = ${q(sol[0].id)} and t.alvo_id = ${q(alvos[0].id)}`)
  afirmar(certasDoBloqueado.certas === 0, 'BD-09 · e a resposta bloqueada não conferiu a senha (nenhum acerto gravado para o par)', [`acertos gravados ${certasDoBloqueado.certas}`])
  afirmar(d[0].ok === 1 && d[0].falhas === 0 || d[0].erros.sem_direito !== undefined, 'BD-09 · outro solicitante, sem erros, não é bloqueado pelo mesmo alvo (passa da etapa da senha)', detalheErros(d))
}

// ───────────────────────── cenário 2: colaborador_entrar ─────────────────────────

async function cenarioColaborador() {
  console.log('\n# BD-09 · colaborador_entrar: 5 erros em 15 minutos mesmo com tentativas simultâneas')
  const [c] = await consulta(`insert into public.colaboradores (loja_id, nome, slug, pin_hash)
    values ((select id from public.lojas where codigo = 'PNZ'), 'BD09 ${SUFIXO}', 'bd09-${SUFIXO}', extensions.crypt('1357', extensions.gen_salt('bf'))) returning id;`)
  // anon: sem JWT. PIN errado devolve a linha com erro (e grava); bloqueado também devolve erro, mas aqui vira exceção para contar (nada a gravar).
  const corpo = `declare x text; begin select erro into x from public.colaborador_entrar('PNZ', 'bd09-${SUFIXO}', '0000');
    if x like 'Muitas tentativas%' then raise exception using message = x, hint = 'bloqueado'; end if; end;`
  const rs = await rodarSessoes(Array.from({ length: 8 }, (_, i) => ({ nome: `P${i + 1}`, auth: '', iteracoes: 3, corpo })))
  const [t] = await consulta(`select count(*) filter (where not ok), count(*) filter (where ok) from public.colaborador_tentativas where colaborador_id = ${q(c[0])};`)
  afirmar(sobreposicao(rs) > 0, `BD-09 · as 8 sessões do PIN rodaram ao mesmo tempo (sobreposição de ${Math.round(sobreposicao(rs))} ms)`)
  afirmar(Number(t[0]) === 5, 'BD-09 · 24 PINs errados simultâneos: exatamente 5 falhas gravadas', [`gravadas ${t[0]}`, ...detalheErros(rs)])
  afirmar(rs.reduce((x, r) => x + r.ok, 0) === 5 && somaErros(rs).bloqueado === 19, 'BD-09 · 5 respostas "PIN incorreto" e 19 "Muitas tentativas"', detalheErros(rs))
}

// ───────────────────────── cenário 3: movimentos do caixa com o mesmo uuid ─────────────────────────

async function cenarioMovimentos() {
  console.log('\n# BD-09 · sangria, suprimento e crédito: o mesmo p_uuid_local em várias sessões vira um movimento só')
  const [adm] = await consulta(`select u.auth_id from public.usuarios u join public.perfis p on p.id = u.perfil_id where p.eh_administrador and u.ativo order by u.login limit 1;`)
  if (!adm) throw new Error('sem usuário administrador no pdv_teste')
  await psql(`insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco)
    select t.loja_id, t.id, t.usuario_fixo_id, t.usuario_fixo_id, 100 from public.terminais t join public.lojas l on l.id = t.loja_id
    where l.codigo = 'PNZ' and t.numero = 1 and t.usuario_fixo_id is not null and not exists (select 1 from public.caixas c where c.terminal_id = t.id and c.fechado_em is null);`)
  const [cx] = await consulta(`select c.id from public.caixas c join public.terminais t on t.id = c.terminal_id join public.lojas l on l.id = c.loja_id
    where l.codigo = 'PNZ' and c.fechado_em is null order by t.numero limit 1;`)
  if (!cx) throw new Error('sem caixa aberto na PNZ no pdv_teste')
  const [cli] = await consulta(`insert into public.clientes (nome, telefone, limite_prazo) values ('BD09 ${SUFIXO}', '879999${SUFIXO.replace(/\D/g, '0').padEnd(5, '0').slice(0, 5)}', 0) returning id;`)
  const forma = (await consulta(`select f.id from public.formas_pagamento f join public.lojas l on l.id = f.loja_id where l.codigo = 'PNZ' and f.tipo = 'dinheiro' and f.ativa order by f.ordem limit 1;`))[0][0]
  const tag = `BD-09 ${SUFIXO}`

  const casos = [
    { nome: 'suprimento', chamada: (u: string) => `public.suprimento(${q(cx[0])}::uuid, 50, ${q(tag + ' suprimento')}, null, ${q(u)}::uuid)` },
    { nome: 'sangria', chamada: (u: string) => `public.sangria(${q(cx[0])}::uuid, 1, ${q(tag + ' sangria')}, 'conta_banco', null, null, ${q(u)}::uuid)` },
    { nome: 'crédito lançado', chamada: (u: string) => `public.lancar_credito_cliente(${q(cx[0])}::uuid, ${q(cli[0])}::uuid, 5, ${q(forma)}::uuid, ${q(tag + ' credito')}, null, ${q(u)}::uuid)` },
  ]
  for (const caso of casos) {
    const uuid = randomUUID()
    const corpo = `declare rid uuid; begin rid := ${caso.chamada(uuid)};
      if rid is distinct from (select m.id from public.movimentos_caixa m where m.uuid_local = ${q(uuid)}::uuid) then raise exception 'id diferente do movimento gravado'; end if; end;`
    const rs = await rodarSessoes(Array.from({ length: 6 }, (_, i) => ({ nome: `${caso.nome} ${i + 1}`, auth: adm[0], iteracoes: 2, corpo })))
    const [m] = await consulta(`select count(*) from public.movimentos_caixa where uuid_local = ${q(uuid)}::uuid;`)
    afirmar(Number(m[0]) === 1, `BD-09 · ${caso.nome}: 12 chamadas simultâneas com o mesmo uuid gravam um movimento só`, [`movimentos ${m[0]}`, ...detalheErros(rs)])
    afirmar(rs.reduce((x, r) => x + r.ok, 0) === 12 && rs.every((r) => r.falhas === 0), `BD-09 · ${caso.nome}: todas as 12 chamadas voltam sem erro e com o id do movimento gravado`, detalheErros(rs))
    if (caso.nome === 'crédito lançado') {
      const [k] = await consulta(`select count(*) from public.credito_movimentos where cliente_id = ${q(cli[0])}::uuid and origem = 'lancamento_caixa';`)
      afirmar(Number(k[0]) === 1, 'BD-09 · crédito lançado: o cliente recebeu o crédito uma vez só', [`lançamentos de crédito ${k[0]}`])
    }
  }
}

// ───────────────────────── principal ─────────────────────────

async function principal(args: string[]): Promise<number> {
  const estrito = args.includes('--estrito')
  const quais = args.filter((a) => !a.startsWith('--'))
  const rodar = (nome: string) => quais.length === 0 || quais.includes(nome)

  if (cfg.banco === 'postgres') {
    console.error('Recusado: este teste grava de verdade (commit). Use um banco de teste: PDV_DB=pdv_teste (scripts/db/recriar-teste.sh).')
    return 2
  }
  console.log(`Concorrência · ${cfg.ssh} · ${cfg.container} · banco ${cfg.banco}`)

  const sonda = await psql(`select 'conectado', to_regclass('public.tentativas_senha') is not null,
    exists (select 1 from pg_attribute where attrelid = 'public.movimentos_caixa'::regclass and attname = 'uuid_local' and not attisdropped);`, 60_000)
  if (!sonda.saida.includes('conectado')) {
    const semBanco = /does not exist/.test(sonda.erros)
    console.log(semBanco ? `NÃO TESTÁVEL: o banco ${cfg.banco} não existe (rode scripts/db/recriar-teste.sh)` : `Sem acesso ao banco:\n${sonda.erros.trim()}`)
    return semBanco ? (estrito ? 1 : 0) : 2
  }
  if (!/conectado\|t\|t/.test(sonda.saida)) {
    console.log('NÃO TESTÁVEL: faltam as migrações 1000 e 1010 no banco de teste (DB_NAME=pdv_teste scripts/db/aplicar.sh)')
    return estrito ? 1 : 0
  }

  try {
    if (rodar('autorizar')) await cenarioAutorizar()
    if (rodar('colaborador')) await cenarioColaborador()
    if (rodar('movimentos')) await cenarioMovimentos()
  } finally {
    await limpar()
  }

  console.log(`\n1..${numeroTeste}`)
  console.log(`Concorrência: ${numeroTeste - falhas} passaram, ${falhas} falharam · banco ${cfg.banco} (usuários, colaborador, cliente e movimentos do teste foram apagados)`)
  return falhas > 0 ? 1 : 0
}

principal(process.argv.slice(2)).then(
  (codigo) => process.exit(codigo),
  (erro) => {
    console.error(erro instanceof Error ? erro.message : erro)
    process.exit(2)
  },
)
