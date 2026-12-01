/**
 * BD-04 · 200 finalizações concorrentes pela finalizar_venda, em várias sessões ao mesmo tempo, no banco `pdv_teste`.
 * Cobre também, com a mesma estrutura, a corrida pelo último saldo (ES-04 e BD-03: saldo nunca negativo).
 *
 *   npm run test:rpc:concorrente                  tudo (numeração + estoque)
 *   npm run test:rpc:concorrente -- numeracao     só a numeração (200 finalizações em 8 sessões)
 *   npm run test:rpc:concorrente -- estoque       só as corridas de estoque
 *   npm run test:rpc:concorrente -- corridas      só as corridas entre duas sessões (mesmo uuid_local em troca e baixa,
 *                                                 finalizar a mesma venda duas vezes, troca e devolução do mesmo item)
 *   npm run test:rpc:concorrente -- --rodadas 8   quantas vezes repetir cada corrida (4 por padrão)
 *   npm run test:rpc:concorrente -- --total 400   outro total de finalizações (múltiplo de 8)
 *   npm run test:rpc:concorrente -- --estrito     "não testável" (sem pdv_teste) também reprova
 *
 * Por que não é um arquivo .sql do `npm run test:rpc`: o executor roda cada arquivo numa transação desfeita no fim e numa conexão só.
 * Aqui são várias conexões ao mesmo tempo e o COMMIT de cada venda é de verdade, senão uma sessão não enxerga o que a outra fez.
 * Por isso o script só roda em banco de teste isolado (recusa `postgres`): cria os dados no `pdv_teste` e deixa as vendas lá.
 * Para recomeçar do zero: scripts/db/recriar-teste.sh.
 *
 * Variáveis: PDV_SSH (smokehousevps), PDV_DB_CONTAINER (apps_supabase-db-1), PDV_DB (pdv_teste), PDV_DB_USER (postgres).
 * Código de saída: 0 passou (ou não testável sem --estrito), 1 falhou, 2 não alcançou o banco / banco recusado.
 *
 * Arquivo único e sem import relativo: o Node roda este .ts direto (remoção de tipos).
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

const CHAVE_LARGADA = 777001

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

/** Linhas "a|b|c" de uma consulta, sem a linha vazia que o select de função void deixa. */
function linhas(s: string): string[][] {
  return s.split('\n').filter((l) => l.trim() !== '').map((l) => l.split('|'))
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`

// ───────────────────────── relatório (TAP) ─────────────────────────

let numeroTeste = 0
let falhas = 0
const relatorio: string[] = []

function afirmar(passou: boolean, nome: string, detalhe: string[] = []) {
  numeroTeste += 1
  if (!passou) falhas += 1
  const linha = `${passou ? 'ok' : 'not ok'} ${numeroTeste} - ${nome}`
  relatorio.push(linha)
  console.log(linha)
  if (!passou) for (const d of detalhe) console.log(`#   ${d}`)
}

// ───────────────────────── sessões concorrentes ─────────────────────────

interface Sessao {
  nome: string
  /** sub do JWT simulado (usuarios.auth_id) */
  auth: string
  iteracoes: number
  /** corpo plpgsql de UMA tentativa; um erro conta como falha e é desfeito */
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
  return `
select pg_advisory_lock_shared(${CHAVE_LARGADA});
select pg_advisory_unlock_shared(${CHAVE_LARGADA});
select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: s.auth, role: 'authenticated' }))}, false);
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

/**
 * Larga todas as sessões juntas: um psql do coordenador segura um advisory lock exclusivo; cada sessão começa
 * pedindo o mesmo lock (compartilhado) e fica parada até o coordenador soltar. Só solta quando todas estão esperando.
 */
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
    const semResultado = !m
    return {
      nome: r.s.nome, ok: j.ok, falhas: j.falhas, erros: semResultado ? { 'sessão sem resultado': 1 } : j.erros,
      inicio: j.inicio, fim: j.fim, saidaPsql: fins[i],
    }
  })
}

function sobreposicao(rs: ResultadoSessao[]): number {
  return Math.min(...rs.map((r) => r.fim)) - Math.max(...rs.map((r) => r.inicio))
}

function resumirErros(rs: ResultadoSessao[]): string[] {
  const todos: Record<string, number> = {}
  for (const r of rs) for (const [k, v] of Object.entries(r.erros)) todos[k] = (todos[k] ?? 0) + v
  const extras = rs.filter((r) => r.saidaPsql.codigo !== 0).map((r) => `${r.nome}: ${r.saidaPsql.erros.split('\n').filter((l) => /ERROR|executor/.test(l)).join(' / ')}`)
  return [...Object.entries(todos).map(([k, v]) => `${v} × ${k}`), ...extras]
}

// ───────────────────────── preparação no pdv_teste ─────────────────────────

interface Terminal { loja: string; lojaId: string; numero: number; id: string; auth: string; serie: number; forma: string }

async function carregarTerminais(): Promise<Terminal[]> {
  const r = await psql(`
    select l.codigo, l.id, t.numero, t.id, u.auth_id, t.serie_nfce,
           (select f.id from public.formas_pagamento f where f.loja_id = l.id and f.tipo = 'pix' and f.ativa order by f.ordem limit 1)
    from public.terminais t join public.lojas l on l.id = t.loja_id join public.usuarios u on u.id = t.usuario_fixo_id
    where t.ativo and l.ativa and u.ativo order by l.codigo, t.numero;`)
  if (r.codigo !== 0) throw new Error(r.erros)
  return linhas(r.saida).map(([loja, lojaId, numero, id, auth, serie, forma]) => ({ loja, lojaId, numero: Number(numero), id, auth, serie: Number(serie), forma }))
}

/** Um caixa aberto por terminal (o seed do pdv_teste deixa aberto; se não, abre direto, como o próprio seed faz). */
async function garantirCaixas(ts: Terminal[]) {
  const sql = ts.map((t) => `insert into public.caixas (loja_id, terminal_id, usuario_id, aberto_por, fundo_troco)
    select t.loja_id, t.id, t.usuario_fixo_id, t.usuario_fixo_id, 100 from public.terminais t
    where t.id = ${q(t.id)} and not exists (select 1 from public.caixas c where c.terminal_id = t.id and c.fechado_em is null);`).join('\n')
  const r = await psql(sql)
  if (r.codigo !== 0) throw new Error(r.erros)
}

interface Produto { id: string; preco: string }

/** Produtos baratos e ativos, com a Frente de cada loja abastecida (1000) e sem reservas penduradas. */
async function escolherProdutos(n: number, pular = 0): Promise<Produto[]> {
  const r = await psql(`select id, preco_venda from public.produtos where ativo and preco_venda between 2 and 100 and preco_atacado is null order by codigo offset ${pular} limit ${n};`)
  if (r.codigo !== 0) throw new Error(r.erros)
  const ps = linhas(r.saida).map(([id, preco]) => ({ id, preco }))
  if (ps.length < n) throw new Error(`o pdv_teste só tem ${ps.length} produtos ativos; precisa de ${n} (rode scripts/db/semear.sh)`)
  return ps
}

async function abastecer(lojaIds: string[], produtos: Produto[], frente: number, fundo: number) {
  const ids = produtos.map((p) => q(p.id)).join(', ')
  const lojas = lojaIds.map(q).join(', ')
  const adm = (await escalar(`select u.auth_id from public.usuarios u join public.perfis p on p.id = u.perfil_id where p.eh_administrador and u.ativo limit 1;`))[0]
  if (!adm) throw new Error('sem usuário administrador no pdv_teste')
  // entradas e saídas de ajuste pelas RPCs (e não update direto), para o rastreio do produto continuar batendo com os saldos
  const r = await comoUsuario(adm, `
    delete from public.reservas where loja_id in (${lojas}) and produto_id in (${ids});
    do $$
    declare r record; atual int;
    begin
      for r in select l, p, loc, case loc when 'frente' then ${frente} else ${fundo} end as alvo
               from unnest(array[${lojas}]::uuid[]) l, unnest(array[${ids}]::uuid[]) p, unnest(array['frente', 'fundo']) loc loop
        atual := interno.saldo(r.l, r.p, r.loc);
        if r.alvo > atual then perform public.estoque_entrada(r.l, r.p, r.loc, r.alvo - atual, 'ajuste_inventario');
        elsif r.alvo < atual then perform public.estoque_saida(r.l, r.p, r.loc, atual - r.alvo, 'ajuste_inventario');
        end if;
      end loop;
    end $$;`)
  if (r.codigo !== 0) throw new Error(r.erros)
}

/** NFC-e criadas pelo teste ficam "aguardando autorização": marca como autorizadas em homologação, como o seed faz, para não travar o fechamento de caixa. */
async function liberarNfce(tag: string) {
  const r = await psql(`
    update public.vendas set situacao = 'finalizada' where observacao = ${q(tag)} and situacao = 'aguardando_autorizacao';
    update public.nfce set situacao = 'autorizada', ambiente = 2, tp_emis = 1, dh_emi = criado_em,
      chave = '99' || lpad(serie::text, 3, '0') || lpad(numero::text, 9, '0') || lpad((abs(hashtext(id::text)) % 1000000000000000000)::text, 30, '0'),
      protocolo = '9' || lpad(numero::text, 14, '0'), xmotivo = 'Autorizado o uso da NF-e (teste)'
    where venda_id in (select id from public.vendas where observacao = ${q(tag)});`)
  if (r.codigo !== 0) throw new Error(r.erros)
}

function corpoVenda(t: Terminal, tipo: 'dav' | 'nfce', p: Produto, tag: string): string {
  return `
      vid := public.abrir_venda(${q(t.id)}::uuid, ${q(tipo)});
      perform public.lancar_item(vid, ${q(p.id)}::uuid, 1);
      perform public.definir_observacao_venda(vid, ${q(tag)});
      perform public.finalizar_venda(vid, jsonb_build_array(jsonb_build_object('forma_id', ${q(t.forma)}, 'valor', ${p.preco})));`
}

const declaracaoVenda = 'vid uuid;'

function sessaoVenda(nome: string, t: Terminal, tipo: 'dav' | 'nfce', p: Produto, iteracoes: number, tag: string): Sessao {
  // vid precisa existir no DECLARE: o bloco da sessão declara só os contadores, então a tentativa abre o próprio bloco
  return { nome, auth: t.auth, iteracoes, corpo: `declare ${declaracaoVenda} begin ${corpoVenda(t, tipo, p, tag)} end;` }
}

// ───────────────────────── cenário 1: numeração ─────────────────────────

async function cenarioNumeracao(ts: Terminal[], total: number) {
  console.log(`\n# BD-04 · numeração: ${total} finalizações em ${ts.length * 2} sessões simultâneas (DAV e NFC-e de cada um dos ${ts.length} terminais)`)
  const sessoes = ts.length * 2
  const por = Math.floor(total / sessoes)
  const produtos = await escolherProdutos(sessoes)
  await abastecer([...new Set(ts.map((t) => t.lojaId))], produtos, 1000, 1000)

  const tag = `QA-BD-04 ${randomUUID()}`
  const antes = await psql(`select l.codigo, n.tipo, n.serie, n.ultimo from public.numeracoes n join public.lojas l on l.id = n.loja_id where n.tipo in ('dav', 'nfce');`)
  const base = new Map(linhas(antes.saida).map(([loja, tipo, serie, ultimo]) => [`${loja}|${tipo}|${serie}`, Number(ultimo)]))

  const lista: Sessao[] = []
  const esperado = new Map<string, number>()
  ts.forEach((t, i) => {
    lista.push(sessaoVenda(`${t.loja} T${t.numero} DAV`, t, 'dav', produtos[i * 2], por, tag))
    lista.push(sessaoVenda(`${t.loja} T${t.numero} NFC-e`, t, 'nfce', produtos[i * 2 + 1], por, tag))
    esperado.set(`${t.loja}|dav|0`, (esperado.get(`${t.loja}|dav|0`) ?? 0) + por)
    esperado.set(`${t.loja}|nfce|${t.serie}`, (esperado.get(`${t.loja}|nfce|${t.serie}`) ?? 0) + por)
  })

  const rs = await rodarSessoes(lista)
  await liberarNfce(tag)
  const finalizadas = rs.reduce((a, r) => a + r.ok, 0)
  const falhou = rs.reduce((a, r) => a + r.falhas, 0)
  afirmar(finalizadas === por * sessoes && falhou === 0, `BD-04 · ${por * sessoes} finalizações concorrentes pela finalizar_venda, sem nenhum erro`,
    [`finalizadas ${finalizadas}, com erro ${falhou}`, ...resumirErros(rs)])
  const sob = sobreposicao(rs)
  afirmar(sob > 0, `BD-04 · as ${sessoes} sessões rodaram ao mesmo tempo (sobreposição de ${Math.round(sob)} ms)`,
    rs.map((r) => `${r.nome}: ${Math.round(r.fim - r.inicio)} ms`))

  const v = await psql(`
    select l.codigo, v.tipo, v.serie, count(*), count(distinct v.numero), min(v.numero), max(v.numero)
      from public.vendas v join public.lojas l on l.id = v.loja_id where v.observacao = ${q(tag)} and v.numero is not null group by 1, 2, 3 order by 1, 2, 3;
    select '#duplicados', count(*) from (select 1 from public.vendas where numero is not null group by loja_id, tipo, serie, numero having count(*) > 1) x;
    select '#nfce_duplicadas', count(*) from (select 1 from public.nfce group by loja_id, serie, numero having count(*) > 1) x;
    select '#sem_um_pagamento', count(*) from public.vendas v where v.observacao = ${q(tag)} and (select count(*) from public.venda_pagamentos p where p.venda_id = v.id) <> 1;
    select '#reservas_penduradas', count(*) from public.reservas r join public.vendas v on v.id = r.venda_id where v.observacao = ${q(tag)};
    select '#abertas', count(*) from public.vendas v where v.observacao = ${q(tag)} and v.situacao = 'aberta';
    select '#saldo_negativo', count(*) from public.estoque_saldos where quantidade < 0;
    select '#nfce_sem_registro', count(*) from public.vendas v where v.observacao = ${q(tag)} and v.tipo = 'nfce' and not exists (select 1 from public.nfce n where n.venda_id = v.id and n.numero = v.numero);
    select 'ultimo', l.codigo, n.tipo, n.serie, n.ultimo from public.numeracoes n join public.lojas l on l.id = n.loja_id where n.tipo in ('dav', 'nfce');`)
  if (v.codigo !== 0) throw new Error(v.erros)
  const l = linhas(v.saida)
  const grupos = l.filter((x) => !x[0].startsWith('#') && x[0] !== 'ultimo')
  const ultimos = new Map(l.filter((x) => x[0] === 'ultimo').map((x) => [`${x[1]}|${x[2]}|${x[3]}`, Number(x[4])]))
  const contagem = (k: string) => Number(l.find((x) => x[0] === k)?.[1] ?? NaN)

  for (const [chave, n] of esperado) {
    const [loja, tipo, serie] = chave.split('|')
    const g = grupos.find((x) => x[0] === loja && x[1] === tipo && x[2] === serie)
    const rotulo = tipo === 'dav' ? `DAV da ${loja}` : `NFC-e série ${serie} da ${loja}`
    const [cont, distintos, minimo, maximo] = g ? [Number(g[3]), Number(g[4]), Number(g[5]), Number(g[6])] : [0, 0, 0, 0]
    const inicio = (base.get(chave) ?? 0) + 1
    afirmar(cont === n && distintos === n, `BD-04 · ${rotulo}: ${n} números e nenhum repetido`, [`vendas ${cont}, números distintos ${distintos}`])
    afirmar(minimo === inicio && maximo === inicio + n - 1, `BD-04 · ${rotulo}: sem buraco, de ${inicio} a ${inicio + n - 1}`, [`saiu de ${minimo} a ${maximo}`])
    afirmar(ultimos.get(chave) === inicio + n - 1, `BD-04 · ${rotulo}: a numeração da loja terminou em ${inicio + n - 1}`, [`numeracoes.ultimo = ${ultimos.get(chave)}`])
  }
  afirmar(contagem('#duplicados') === 0, 'BD-04 · nenhum número repetido em todo o banco (loja, tipo, série, número)')
  afirmar(contagem('#nfce_duplicadas') === 0 && contagem('#nfce_sem_registro') === 0, 'BD-04 · cada NFC-e tem o seu registro fiscal, com o mesmo número e sem repetir')
  afirmar(contagem('#sem_um_pagamento') === 0, 'BD-04 · cada venda tem um pagamento só (nada lançado em dobro)')
  afirmar(contagem('#reservas_penduradas') === 0 && contagem('#abertas') === 0, 'BD-04 · nenhuma venda ficou aberta nem com reserva pendurada')
  afirmar(contagem('#saldo_negativo') === 0, 'BD-04 · nenhum saldo de estoque ficou negativo')
}

// ───────────────────────── cenário 2: corrida pelo último saldo ─────────────────────────

async function cenarioEstoque(ts: Terminal[]) {
  console.log('\n# ES-04 / BD-03 · corrida pelo último saldo: o estoque nunca fica negativo')
  const pnz = ts.filter((t) => t.loja === ts[0].loja)
  if (pnz.length < 2) throw new Error('precisa de 2 terminais na mesma loja')
  const loja = pnz[0]
  const gerente = await psql(`select u.auth_id from public.usuarios u join public.perfis p on p.id = u.perfil_id where p.codigo = 'gerente' and u.ativo limit 1;`)
  const auth = linhas(gerente.saida)[0]?.[0]
  if (!auth) throw new Error('sem usuário com perfil gerente no pdv_teste')
  const [pt, pv] = await escolherProdutos(2, 20)

  // A) quatro sessões transferem 1 unidade por vez do Fundo para a Frente: só há 25 no Fundo
  await abastecer([loja.lojaId], [pt], 5, 25)
  const desdeA = await psql(`select clock_timestamp();`)
  const relogioA = linhas(desdeA.saida)[0][0]
  const corpoTransf = `perform public.estoque_transferir(${q(loja.lojaId)}::uuid, 'fundo', 'frente', jsonb_build_array(jsonb_build_object('produto_id', ${q(pt.id)}, 'quantidade', 1)));`
  const a = await rodarSessoes([1, 2, 3, 4].map((i) => ({ nome: `transferência ${i}`, auth, iteracoes: 10, corpo: corpoTransf })))
  const okA = a.reduce((x, r) => x + r.ok, 0)
  const errA = a.reduce((x, r) => x + (r.erros.estoque_insuficiente ?? 0), 0)
  const outrosA = a.reduce((x, r) => x + r.falhas, 0) - errA
  afirmar(okA === 25 && errA === 15 && outrosA === 0, 'ES-04 · 4 sessões × 10 transferências de 1 unidade com 25 no Fundo: 25 passam e 15 são recusadas por estoque',
    [`passaram ${okA}, recusadas por estoque ${errA}, outros erros ${outrosA}`, ...resumirErros(a)])
  const sa = await psql(`
    select (select quantidade from public.estoque_saldos where loja_id = ${q(loja.lojaId)} and produto_id = ${q(pt.id)} and local = 'fundo'),
           (select quantidade from public.estoque_saldos where loja_id = ${q(loja.lojaId)} and produto_id = ${q(pt.id)} and local = 'frente'),
           (select min(saldo_depois) from public.estoque_movimentos where loja_id = ${q(loja.lojaId)} and produto_id = ${q(pt.id)} and criado_em >= ${q(relogioA)}::timestamptz),
           (select count(*) from public.transferencias t where t.loja_id = ${q(loja.lojaId)} and t.criado_em >= ${q(relogioA)}::timestamptz);`)
  const [fundoA, frenteA, minimoA, qtdTransf] = linhas(sa.saida)[0].map(Number)
  afirmar(fundoA === 0 && frenteA === 30, 'ES-04 · depois da corrida o Fundo ficou em 0 e a Frente em 30 (5 + 25), sem unidade criada nem perdida', [`Fundo ${fundoA}, Frente ${frenteA}`])
  afirmar(minimoA >= 0, 'ES-04 · nenhum movimento da corrida deixou saldo negativo (menor saldo_depois = ' + minimoA + ')')
  afirmar(qtdTransf === 25, 'ES-04 · só as 25 transferências aceitas ficaram gravadas', [`gravadas ${qtdTransf}`])

  // B) dois terminais da mesma loja vendem 1 unidade por vez do mesmo produto: só há 25 na Frente
  await abastecer([loja.lojaId], [pv], 25, 0)
  const tag = `QA-BD-03 ${randomUUID()}`
  const b = await rodarSessoes(pnz.slice(0, 2).map((t) => sessaoVenda(`${t.loja} T${t.numero} DAV`, t, 'dav', pv, 20, tag)))
  const okB = b.reduce((x, r) => x + r.ok, 0)
  const errB = b.reduce((x, r) => x + (r.erros.sem_estoque_frente ?? 0), 0)
  const outrosB = b.reduce((x, r) => x + r.falhas, 0) - errB
  afirmar(okB === 25 && errB === 15 && outrosB === 0, 'BD-03 · 2 terminais × 20 vendas de 1 unidade com 25 na Frente: 25 finalizam e 15 são recusadas por falta de estoque',
    [`finalizadas ${okB}, recusadas por estoque ${errB}, outros erros ${outrosB}`, ...resumirErros(b)])
  const sb = await psql(`
    select (select quantidade from public.estoque_saldos where loja_id = ${q(loja.lojaId)} and produto_id = ${q(pv.id)} and local = 'frente'),
           (select count(*) from public.vendas where observacao = ${q(tag)} and situacao = 'finalizada'),
           (select count(*) from public.reservas where loja_id = ${q(loja.lojaId)} and produto_id = ${q(pv.id)}),
           (select count(*) from public.vendas where observacao = ${q(tag)} and situacao = 'aberta');`)
  const [frenteB, vendidas, reservas, abertas] = linhas(sb.saida)[0].map(Number)
  afirmar(frenteB === 0 && vendidas === 25, 'BD-03 · a Frente terminou em 0 com 25 vendas finalizadas (nenhuma venda a mais que o estoque)', [`Frente ${frenteB}, vendas ${vendidas}`])
  afirmar(reservas === 0 && abertas === 0, 'BD-03 · as tentativas recusadas não deixaram reserva nem venda aberta', [`reservas ${reservas}, abertas ${abertas}`])
}

// ───────────────────────── cenário 3: corridas entre duas sessões ─────────────────────────

async function comoUsuario(auth: string, sql: string): Promise<SaidaPsql> {
  return psql(`select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: auth, role: 'authenticated' }))}, false);\n${sql}`)
}

function retornos(r: ResultadoSessao): string[] {
  return [...r.saidaPsql.erros.matchAll(/RETORNO (.+)/g)].map((m) => m[1].trim())
}

/** Abre uma venda DAV de `qtd` unidades de `p` e, se pedido, finaliza (à vista em PIX ou a prazo em 1x). Devolve o id da venda. */
async function prepararVenda(t: Terminal, p: Produto, qtd: number, opcoes: { finalizar?: boolean; prazo?: boolean; cliente?: string } = {}): Promise<string> {
  const total = `(select preco_venda * ${qtd} from public.produtos where id = ${q(p.id)}::uuid)`
  const pagamento = opcoes.prazo
    ? `jsonb_build_array(jsonb_build_object('forma_id', (select f.id from public.formas_pagamento f where f.loja_id = ${q(t.lojaId)}::uuid and f.tipo = 'prazo' order by f.ordem limit 1), 'valor', ${total})),
       0, 0, jsonb_build_object('parcelas', 1, 'primeiro_vencimento', (public.hoje() + 30)::text)`
    : `jsonb_build_array(jsonb_build_object('forma_id', ${q(t.forma)}::uuid, 'valor', ${total}))`
  const r = await comoUsuario(t.auth, `
    select public.abrir_venda(${q(t.id)}::uuid, 'dav') as v \\gset
    select count(*) from public.lancar_item(:'v'::uuid, ${q(p.id)}::uuid, ${qtd});
    ${opcoes.cliente ? `select public.definir_cliente_venda(:'v'::uuid, ${q(opcoes.cliente)}::uuid);` : ''}
    ${opcoes.finalizar ? `select count(*) from public.finalizar_venda(:'v'::uuid, ${pagamento});` : ''}
    select 'VENDA|' || :'v';`)
  const id = linhas(r.saida).find((l) => l[0] === 'VENDA')?.[1]
  if (r.codigo !== 0 || !id) throw new Error(`não consegui preparar a venda: ${r.erros}`)
  return id
}

async function escalar(sql: string): Promise<string[]> {
  const r = await psql(sql)
  if (r.codigo !== 0) throw new Error(r.erros)
  return linhas(r.saida)[0] ?? []
}

async function cenarioCorridas(ts: Terminal[], rodadas: number) {
  console.log(`\n# BD-04 / CX-05 / BD-06 · corridas entre duas sessões ao mesmo tempo (${rodadas} rodadas cada)`)
  const t1 = ts[0]
  const [pa, pb, pc, pd] = await escolherProdutos(4, 8)
  await abastecer([t1.lojaId], [pa, pb, pc, pd], 1000, 1000)
  const loja = t1.lojaId
  const saldo = async (p: Produto) => Number((await escalar(`select quantidade from public.estoque_saldos where loja_id = ${q(loja)}::uuid and produto_id = ${q(p.id)}::uuid and local = 'frente';`))[0])
  const preco = async (p: Produto) => Number((await escalar(`select preco_venda from public.produtos where id = ${q(p.id)}::uuid;`))[0])
  const falhasRodada: Record<string, string[]> = {}
  const falhou = (cenario: string, msg: string) => (falhasRodada[cenario] ??= []).push(msg)
  const iguais = (a: string[]) => a.length === 2 && a[0] === a[1]

  // R1 · registrar_troca com o mesmo uuid_local em duas sessões
  for (let i = 1; i <= rodadas; i++) {
    const o = await prepararVenda(t1, pa, 1, { finalizar: true })
    const d = await prepararVenda(t1, pb, 1) // a venda de destino já tem item: o crédito de troca vai para ela
    const item = (await escalar(`select id from public.venda_itens where venda_id = ${q(o)}::uuid;`))[0]
    const antes = await saldo(pa)
    const u = randomUUID()
    const corpo = `raise notice 'RETORNO %', public.registrar_troca(${q(o)}::uuid, ${q(d)}::uuid, ${q(JSON.stringify([{ venda_item_id: item, quantidade: 1 }]))}::jsonb, null, null, ${q(u)}::uuid);`
    const rs = await rodarSessoes([1, 2].map((n) => ({ nome: `troca ${n}`, auth: t1.auth, iteracoes: 1, corpo })))
    const ret = rs.flatMap(retornos)
    const [n, credito, mov] = await escalar(`select (select count(*) from public.trocas where uuid_local = ${q(u)}::uuid),
        (select credito_troca from public.vendas where id = ${q(d)}::uuid),
        (select count(*) from public.estoque_movimentos where tipo = 'troca' and origem_id in (select id from public.trocas where uuid_local = ${q(u)}::uuid));`)
    if (rs.some((r) => r.ok !== 1) || !iguais(ret)) falhou('R1', `rodada ${i}: retornos ${JSON.stringify(ret)}, ${JSON.stringify(resumirErros(rs))}`)
    if (Number(n) !== 1) falhou('R1gravada', `rodada ${i}: ${n} trocas com o mesmo uuid_local`)
    const depois = await saldo(pa)
    if (Number(credito) !== (await preco(pa)) || Number(mov) !== 1 || depois !== antes + 1)
      falhou('R1efeitos', `rodada ${i}: crédito ${credito} (esperado ${await preco(pa)}), movimentos ${mov}, estoque ${depois} (esperado ${antes + 1})`)
    await comoUsuario(t1.auth, `select public.desfazer_troca(id) from public.trocas where uuid_local = ${q(u)}::uuid; select public.cancelar_venda_aberta(${q(d)}::uuid);`)
  }
  afirmar(!falhasRodada.R1, `CX-05 · registrar_troca com o mesmo uuid_local em 2 sessões ao mesmo tempo: as duas voltam com a mesma troca, sem erro (${rodadas} rodadas)`, falhasRodada.R1)
  afirmar(!falhasRodada.R1gravada, 'CX-05 · o mesmo uuid_local gravou uma troca só, nunca duas', falhasRodada.R1gravada)
  afirmar(!falhasRodada.R1efeitos, 'CX-05 · o crédito de troca e o estoque entraram uma vez só', falhasRodada.R1efeitos)

  // R2 · dar_baixa com o mesmo uuid_local em duas sessões
  const gerente = (await escalar(`select u.auth_id from public.usuarios u join public.perfis p on p.id = u.perfil_id where p.codigo = 'gerente' and u.ativo limit 1;`))[0]
  const cliente = (await escalar(`insert into public.clientes (nome, telefone, limite_prazo) values ('Cliente QA BD-04 ' || gen_random_uuid(), '8799' || lpad(floor(random() * 10000000)::int::text, 7, '0'), 100000) returning id;`))[0]
  for (let i = 1; i <= rodadas; i++) {
    const v = await prepararVenda(t1, pc, 1, { finalizar: true, prazo: true, cliente })
    const [tit, valorTitulo] = await escalar(`select id, valor from public.titulos where venda_id = ${q(v)}::uuid;`)
    const u = randomUUID()
    const corpo = `raise notice 'RETORNO %', public.dar_baixa(array[${q(tit)}::uuid], ${valorTitulo}, jsonb_build_array(jsonb_build_object('forma_id', ${q(t1.forma)}::uuid, 'valor', ${valorTitulo})), 0, false, null, null, null, ${q(u)}::uuid);`
    const rs = await rodarSessoes([1, 2].map((n) => ({ nome: `baixa ${n}`, auth: gerente, iteracoes: 1, corpo })))
    const ret = rs.flatMap(retornos)
    const [n, restante, lanc, recibos] = await escalar(`select (select count(*) from public.baixas where uuid_local = ${q(u)}::uuid),
        (select principal_aberto from public.titulos where id = ${q(tit)}::uuid),
        (select count(*) from public.lancamentos where origem_tabela = 'baixas' and origem_id in (select id from public.baixas where uuid_local = ${q(u)}::uuid)),
        (select count(*) from public.recibos where cliente_id = ${q(cliente)}::uuid and id in (select recibo_id from public.baixas where uuid_local = ${q(u)}::uuid));`)
    if (rs.some((r) => r.ok !== 1) || !iguais(ret)) falhou('R2', `rodada ${i}: retornos ${JSON.stringify(ret)}, ${JSON.stringify(resumirErros(rs))}`)
    if (Number(n) !== 1 || Number(recibos) !== 1) falhou('R2gravada', `rodada ${i}: ${n} baixas e ${recibos} recibos com o mesmo uuid_local`)
    if (Number(restante) !== 0 || Number(lanc) !== 1) falhou('R2efeitos', `rodada ${i}: principal em aberto ${restante}, lançamentos ${lanc}`)
  }
  afirmar(!falhasRodada.R2, `BD-06 · dar_baixa com o mesmo uuid_local em 2 sessões ao mesmo tempo: as duas voltam com o mesmo recibo, sem erro (${rodadas} rodadas)`, falhasRodada.R2)
  afirmar(!falhasRodada.R2gravada, 'BD-06 · o mesmo uuid_local gravou uma baixa e um recibo só', falhasRodada.R2gravada)
  afirmar(!falhasRodada.R2efeitos, 'BD-06 · a parcela foi abatida e o dinheiro lançado uma vez só', falhasRodada.R2efeitos)

  // R3 · finalizar_venda duas vezes na mesma venda, ao mesmo tempo
  for (let i = 1; i <= rodadas; i++) {
    const v = await prepararVenda(t1, pd, 2)
    const antes = await saldo(pd)
    const ultimo = Number((await escalar(`select ultimo from public.numeracoes where loja_id = ${q(loja)}::uuid and tipo = 'dav' and serie = 0;`))[0])
    const pag = `jsonb_build_array(jsonb_build_object('forma_id', ${q(t1.forma)}::uuid, 'valor', (select preco_venda * 2 from public.produtos where id = ${q(pd.id)}::uuid)))`
    const corpo = `perform public.finalizar_venda(${q(v)}::uuid, ${pag});`
    const rs = await rodarSessoes([1, 2].map((n) => ({ nome: `finalizar ${n}`, auth: t1.auth, iteracoes: 1, corpo })))
    const [pags, nUlt, vs] = await escalar(`select (select count(*) from public.venda_pagamentos where venda_id = ${q(v)}::uuid),
        (select ultimo from public.numeracoes where loja_id = ${q(loja)}::uuid and tipo = 'dav' and serie = 0), (select situacao from public.vendas where id = ${q(v)}::uuid);`)
    const okTotal = rs.reduce((x, r) => x + r.ok, 0)
    const recusas = rs.reduce((x, r) => x + (r.erros.venda_nao_aberta ?? 0), 0)
    if (okTotal !== 1 || recusas !== 1) falhou('R3', `rodada ${i}: finalizaram ${okTotal}, recusadas com "venda_nao_aberta" ${recusas}, ${JSON.stringify(resumirErros(rs))}`)
    if (Number(pags) !== 1 || vs !== 'finalizada') falhou('R3gravada', `rodada ${i}: ${pags} pagamentos, situação ${vs}`)
    const depois = await saldo(pd)
    if (Number(nUlt) !== ultimo + 1 || depois !== antes - 2) falhou('R3efeitos', `rodada ${i}: numeração ${ultimo} → ${nUlt}, estoque ${antes} → ${depois} (esperado ${antes - 2})`)
  }
  afirmar(!falhasRodada.R3, `VE-05 · finalizar_venda 2 vezes ao mesmo tempo na mesma venda: uma finaliza e a outra é recusada (${rodadas} rodadas)`, falhasRodada.R3)
  afirmar(!falhasRodada.R3gravada, 'VE-05 · a venda tem um pagamento só e fica "finalizada"', falhasRodada.R3gravada)
  afirmar(!falhasRodada.R3efeitos, 'VE-05 · a corrida gastou um número de DAV só e baixou o estoque uma vez só', falhasRodada.R3efeitos)

  // R4 · troca e devolução do mesmo item ao mesmo tempo (1 unidade vendida)
  const vencedores: Record<string, number> = { troca: 0, devolucao: 0 }
  for (let i = 1; i <= rodadas + 2; i++) {
    const o = await prepararVenda(t1, pa, 1, { finalizar: true })
    const d = await prepararVenda(t1, pb, 1)
    const item = (await escalar(`select id from public.venda_itens where venda_id = ${q(o)}::uuid;`))[0]
    const antes = await saldo(pa)
    const itens = q(JSON.stringify([{ venda_item_id: item, quantidade: 1 }]))
    const rs = await rodarSessoes([
      { nome: 'troca', auth: t1.auth, iteracoes: 1, corpo: `perform pg_sleep(random() * 0.03); perform public.registrar_troca(${q(o)}::uuid, ${q(d)}::uuid, ${itens}::jsonb);` },
      { nome: 'devolução', auth: t1.auth, iteracoes: 1, corpo: `perform pg_sleep(random() * 0.03); perform public.registrar_devolucao(${q(o)}::uuid, ${itens}::jsonb, 'dinheiro');` },
    ])
    const [nTroca, nDev, credito, devolvido] = await escalar(`select (select count(*) from public.trocas where venda_origem_id = ${q(o)}::uuid and situacao <> 'desfeita'),
        (select count(*) from public.devolucoes where venda_id = ${q(o)}::uuid),
        (select credito_troca from public.vendas where id = ${q(d)}::uuid), (select devolvido_valor from public.vendas where id = ${q(o)}::uuid);`)
    const okTotal = rs.reduce((x, r) => x + r.ok, 0)
    const recusas = rs.reduce((x, r) => x + (r.erros.quantidade_invalida ?? 0), 0)
    if (okTotal !== 1 || recusas !== 1) falhou('R4', `rodada ${i}: passaram ${okTotal}, recusadas com "quantidade_invalida" ${recusas}, ${JSON.stringify(resumirErros(rs))}`)
    if (Number(nTroca) + Number(nDev) !== 1) falhou('R4gravada', `rodada ${i}: ${nTroca} troca(s) e ${nDev} devolução(ões) do mesmo item de 1 unidade`)
    const depois = await saldo(pa)
    if (Number(credito) + Number(devolvido) !== (await preco(pa)) || depois !== antes + 1)
      falhou('R4efeitos', `rodada ${i}: crédito de troca ${credito} + devolvido ${devolvido} (esperado ${await preco(pa)} no total), estoque ${antes} → ${depois} (esperado ${antes + 1})`)
    if (Number(nTroca) === 1) {
      vencedores.troca += 1
      await comoUsuario(t1.auth, `select public.desfazer_troca(id) from public.trocas where venda_origem_id = ${q(o)}::uuid and situacao = 'aberta'; select public.cancelar_venda_aberta(${q(d)}::uuid);`)
    } else {
      vencedores.devolucao += 1
      await comoUsuario(t1.auth, `select public.cancelar_venda_aberta(${q(d)}::uuid);`)
    }
  }
  console.log(`# troca × devolução: a troca ganhou ${vencedores.troca} vez(es) e a devolução ${vencedores.devolucao}`)
  afirmar(!falhasRodada.R4, `CX-05 · troca e devolução do mesmo item (1 unidade) ao mesmo tempo: só uma passa e a outra é recusada (${rodadas + 2} rodadas)`, falhasRodada.R4)
  afirmar(!falhasRodada.R4gravada, 'CX-05 · o item de 1 unidade nunca foi devolvido e trocado juntos', falhasRodada.R4gravada)
  afirmar(!falhasRodada.R4efeitos, 'CX-05 · o valor devolvido (crédito de troca ou devolução) e o estoque entraram uma vez só', falhasRodada.R4efeitos)
}

// ───────────────────────── principal ─────────────────────────

async function principal(args: string[]): Promise<number> {
  const estrito = args.includes('--estrito')
  const iTotal = args.indexOf('--total')
  const total = iTotal >= 0 ? Number(args[iTotal + 1]) : 200
  const iRodadas = args.indexOf('--rodadas')
  const rodadas = iRodadas >= 0 ? Number(args[iRodadas + 1]) : 4
  const quais = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--total' && args[i - 1] !== '--rodadas')
  const rodar = (nome: string) => quais.length === 0 || quais.includes(nome)

  if (cfg.banco === 'postgres') {
    console.error('Recusado: este teste grava de verdade (commit). Use um banco de teste: PDV_DB=pdv_teste (scripts/db/recriar-teste.sh).')
    return 2
  }
  console.log(`Concorrência · ${cfg.ssh} · ${cfg.container} · banco ${cfg.banco}`)

  const sonda = await psql(`select 'conectado', to_regprocedure('public.finalizar_venda(uuid, jsonb, numeric, numeric, jsonb, uuid, uuid)') is not null;`, 60_000)
  if (!sonda.saida.includes('conectado')) {
    const semBanco = /does not exist/.test(sonda.erros)
    console.log(semBanco ? `NÃO TESTÁVEL: o banco ${cfg.banco} não existe (rode scripts/db/recriar-teste.sh)` : `Sem acesso ao banco:\n${sonda.erros.trim()}`)
    return semBanco ? (estrito ? 1 : 0) : 2
  }
  if (!/conectado\|t/.test(sonda.saida)) {
    console.log('NÃO TESTÁVEL: falta public.finalizar_venda no banco de teste (rode scripts/db/aplicar.sh com DB_NAME)')
    return estrito ? 1 : 0
  }

  const ts = await carregarTerminais()
  if (ts.length < 4) throw new Error(`o pdv_teste tem ${ts.length} terminais com usuário fixo; esperados 4 (rode scripts/db/semear.sh)`)
  if (!ts.every((t) => t.forma)) throw new Error('falta a forma de pagamento PIX em alguma loja do pdv_teste')
  if (total % (ts.length * 2) !== 0 || total <= 0) throw new Error(`--total precisa ser múltiplo de ${ts.length * 2}`)
  await garantirCaixas(ts)

  if (rodar('numeracao')) await cenarioNumeracao(ts, total)
  if (rodar('estoque')) await cenarioEstoque(ts)
  if (rodar('corridas')) await cenarioCorridas(ts, rodadas)

  console.log(`\n1..${numeroTeste}`)
  console.log(`Concorrência: ${numeroTeste - falhas} passaram, ${falhas} falharam · banco ${cfg.banco} (as vendas do teste ficam lá; scripts/db/recriar-teste.sh recomeça do zero)`)
  return falhas > 0 ? 1 : 0
}

principal(process.argv.slice(2)).then(
  (codigo) => process.exit(codigo),
  (erro) => {
    console.error(erro instanceof Error ? erro.message : erro)
    process.exit(2)
  },
)
