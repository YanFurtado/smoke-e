/**
 * BD-13 · concorrência real em pagar_conta, salvar_conta_pagar e pagar_comissoes (p_uuid_local e p_total_esperado), no banco `pdv_teste`.
 *
 *   npm run test:rpc:donos                    tudo
 *   npm run test:rpc:donos -- uuid            só o mesmo uuid em várias sessões (conta paga uma vez, conta criada uma vez, comissões pagas uma vez)
 *   npm run test:rpc:donos -- duplo           só o clique duplo com uuids diferentes e o mesmo total esperado (um paga, o resto total_mudou)
 *   npm run test:rpc:donos -- corrida         só pagar com o total esperado enquanto entram comissões novas (nada é pago sem ter sido visto)
 *   npm run test:rpc:donos -- --estrito       "não testável" (sem pdv_teste ou sem a migração 1080) também reprova
 *
 * Por que não é um arquivo .sql do `npm run test:rpc`: o executor roda cada arquivo numa transação desfeita no fim e numa conexão só.
 * Aqui são várias conexões ao mesmo tempo e o COMMIT de cada tentativa é de verdade, senão uma sessão não enxerga a outra
 * (é a corrida que a trava das linhas e o advisory lock fecham). Por isso só roda em banco de teste isolado (recusa `postgres`).
 * O teste cria o próprio colaborador, pedidos, comissões e contas (marcados com um sufixo aleatório) e apaga tudo no fim, mesmo se falhar.
 *
 * Variáveis: PDV_SSH (smokehousevps), PDV_DB_CONTAINER (apps_supabase-db-1), PDV_DB (pdv_teste), PDV_DB_USER (postgres).
 * Código de saída: 0 passou (ou não testável sem --estrito), 1 falhou, 2 não alcançou o banco / banco recusado.
 *
 * Arquivo único e sem import relativo: o Node roda este .ts direto (remoção de tipos). A infraestrutura de largada simultânea
 * (lock de largada + sessões psql por ssh) é a mesma do BD-09.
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

const CHAVE_LARGADA = 777013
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

const TAG = `BD-13 ${SUFIXO}`
const BASE_PEDIDO = 940000 + Number(SUFIXO.replace(/\D/g, '0').slice(0, 3)) * 100
let proximoPedido = BASE_PEDIDO

async function limpar() {
  const r = await psql(`
    delete from public.lancamentos where origem_tabela = 'contas_pagar' and origem_id in (select id from public.contas_pagar where descricao like '${TAG}%');
    delete from public.contas_pagar where descricao like '${TAG}%';
    delete from public.comissoes where colaborador_id in (select id from public.colaboradores where slug like 'bd13-${SUFIXO}%');
    delete from public.comissao_pagamentos where colaborador_id in (select id from public.colaboradores where slug like 'bd13-${SUFIXO}%');
    delete from public.pedidos_site where cliente_nome = '${TAG}';
    delete from public.vendas where colaborador_id in (select id from public.colaboradores where slug like 'bd13-${SUFIXO}%');
    delete from public.colaboradores where slug like 'bd13-${SUFIXO}%';`)
  if (r.codigo !== 0) console.error(`# limpeza incompleta: ${r.erros.trim()}`)
}

/** Bloco plpgsql de uma comissão a receber nova do colaborador (pedido do site concluído + comissão), como o concluir_pedido deixa. `num` e `valor` são expressões SQL. */
const comissaoNova = (colab: string, valor: string, num: string) => `declare vid uuid; pid uuid; lid uuid := (select loja_id from public.colaboradores where id = ${q(colab)}::uuid);
  begin
    insert into public.vendas (loja_id, tipo, origem, colaborador_id) values (lid, 'dav', 'site', ${q(colab)}::uuid) returning id into vid;
    insert into public.pedidos_site (loja_id, numero, codigo, venda_id, colaborador_id, cliente_nome, cliente_whatsapp, cliente_nascimento, tipo_entrega, forma_pagamento,
      subtotal, total, situacao, concluido_em)
    values (lid, ${num}, 'B13-' || (${num}), vid, ${q(colab)}::uuid, ${q(TAG)}, '87999990013', '1990-01-01', 'retirada', 'pix', 100, 100, 'concluido', public.agora()) returning id into pid;
    insert into public.comissoes (colaborador_id, pedido_id, base, pct, valor) values (${q(colab)}::uuid, pid, 100, 5, ${valor});
  end;`

async function novoColaborador(sufixo: string, comissoes: number[]): Promise<string> {
  const [c] = await consulta(`insert into public.colaboradores (loja_id, nome, slug, pin_hash)
    values ((select id from public.lojas where codigo = 'PNZ'), ${q(TAG + ' ' + sufixo)}, ${q('bd13-' + SUFIXO + '-' + sufixo)}, extensions.crypt('1357', extensions.gen_salt('bf'))) returning id;`)
  for (const v of comissoes) {
    proximoPedido += 1
    const r = await psql(`do $$ ${comissaoNova(c[0], String(v), String(proximoPedido))} $$;`)
    if (r.codigo !== 0) throw new Error(r.erros)
  }
  return c[0]
}

async function adminAuth(): Promise<string> {
  const [adm] = await consulta(`select u.auth_id from public.usuarios u join public.perfis p on p.id = u.perfil_id where p.eh_administrador and u.ativo and u.auth_id is not null order by u.login limit 1;`)
  if (!adm) throw new Error('sem usuário administrador com conta no Auth no pdv_teste')
  return adm[0]
}

async function contaPnz(tipo: string): Promise<string> {
  return (await consulta(`select c.id from public.contas c join public.lojas l on l.id = c.loja_id where l.codigo = 'PNZ' and c.tipo = ${q(tipo)} and c.ativa limit 1;`))[0][0]
}

// ───────────────────────── cenário 1: o mesmo uuid em várias sessões ─────────────────────────

async function cenarioUuid() {
  console.log('\n# BD-13 · o mesmo p_uuid_local em várias sessões vira uma operação só')
  const adm = await adminAuth()
  const banco = await contaPnz('banco')
  const pnz = (await consulta(`select id from public.lojas where codigo = 'PNZ';`))[0][0]

  // pagar_conta
  const [cp] = await consulta(`insert into public.contas_pagar (loja_id, descricao, categoria, valor, vencimento) values (${q(pnz)}::uuid, ${q(TAG + ' conta')}, 'Outros', 100, '2027-02-01') returning id;`)
  const uPagar = randomUUID()
  const corpoPagar = `begin perform public.pagar_conta(${q(cp[0])}::uuid, ${q(banco)}::uuid, 40, ${q(uPagar)}::uuid); end;`
  const a = await rodarSessoes(Array.from({ length: 6 }, (_, i) => ({ nome: `pagar ${i + 1}`, auth: adm, iteracoes: 2, corpo: corpoPagar })))
  const [pa] = await consulta(`select pago_valor, (select count(*) from public.lancamentos where uuid_local = ${q(uPagar)}::uuid), (select count(*) from public.lancamentos where origem_tabela = 'contas_pagar' and origem_id = ${q(cp[0])}::uuid)
    from public.contas_pagar where id = ${q(cp[0])}::uuid;`)
  afirmar(sobreposicao(a) > 0, `BD-13 · pagar_conta: as 6 sessões rodaram ao mesmo tempo (sobreposição de ${Math.round(sobreposicao(a))} ms)`, a.map((r) => `${r.nome}: ${Math.round(r.fim - r.inicio)} ms`))
  afirmar(Number(pa[0]) === 40 && Number(pa[1]) === 1 && Number(pa[2]) === 1, 'BD-13 · pagar_conta: 12 chamadas simultâneas com o mesmo uuid pagam R$ 40,00 uma vez e gravam um lançamento só',
    [`pago ${pa[0]}, lançamentos do uuid ${pa[1]}, lançamentos da conta ${pa[2]}`, ...detalheErros(a)])
  afirmar(a.reduce((x, r) => x + r.ok, 0) === 12 && a.every((r) => r.falhas === 0), 'BD-13 · pagar_conta: todas as 12 voltam sem erro', detalheErros(a))

  // salvar_conta_pagar
  const uNova = randomUUID()
  const corpoNova = `declare rid uuid; begin rid := public.salvar_conta_pagar(null, ${q(pnz)}::uuid, ${q(JSON.stringify({ descricao: TAG + ' nova', valor: 55, vencimento: '2027-02-02' }))}::jsonb, ${q(uNova)}::uuid);
    if rid is distinct from (select c.id from public.contas_pagar c where c.uuid_local = ${q(uNova)}::uuid) then raise exception 'id diferente da conta gravada'; end if; end;`
  const b = await rodarSessoes(Array.from({ length: 6 }, (_, i) => ({ nome: `nova ${i + 1}`, auth: adm, iteracoes: 2, corpo: corpoNova })))
  const [nb] = await consulta(`select count(*) from public.contas_pagar where descricao = ${q(TAG + ' nova')};`)
  afirmar(Number(nb[0]) === 1, 'BD-13 · salvar_conta_pagar: 12 chamadas simultâneas com o mesmo uuid criam uma conta só', [`contas ${nb[0]}`, ...detalheErros(b)])
  afirmar(b.reduce((x, r) => x + r.ok, 0) === 12 && b.every((r) => r.falhas === 0), 'BD-13 · salvar_conta_pagar: todas as 12 voltam sem erro e com o id da conta gravada', detalheErros(b))

  // pagar_comissoes
  const colab = await novoColaborador('a', [6.1, 4.25, 3.3])
  const uCom = randomUUID()
  const corpoCom = `declare t numeric; begin t := public.pagar_comissoes(${q(colab)}::uuid, 13.65, ${q(uCom)}::uuid);
    if t <> 13.65 then raise exception 'total devolvido %', t; end if; end;`
  const c = await rodarSessoes(Array.from({ length: 6 }, (_, i) => ({ nome: `comissões ${i + 1}`, auth: adm, iteracoes: 2, corpo: corpoCom })))
  const [pc] = await consulta(`select (select count(*) from public.comissao_pagamentos where uuid_local = ${q(uCom)}::uuid), (select count(*) from public.comissao_pagamentos where colaborador_id = ${q(colab)}::uuid),
    (select count(*) from public.comissoes where colaborador_id = ${q(colab)}::uuid and situacao = 'paga' and pagamento_id = (select id from public.comissao_pagamentos where uuid_local = ${q(uCom)}::uuid)),
    (select count(*) from public.comissoes where colaborador_id = ${q(colab)}::uuid and situacao = 'a_receber');`)
  afirmar(Number(pc[0]) === 1 && Number(pc[1]) === 1, 'BD-13 · pagar_comissoes: 12 chamadas simultâneas com o mesmo uuid gravam um pagamento só', [`pagamentos do uuid ${pc[0]}, do colaborador ${pc[1]}`, ...detalheErros(c)])
  afirmar(Number(pc[2]) === 3 && Number(pc[3]) === 0, 'BD-13 · pagar_comissoes: as 3 comissões ficaram pagas, ligadas a esse pagamento', [`pagas ${pc[2]}, a receber ${pc[3]}`])
  afirmar(c.reduce((x, r) => x + r.ok, 0) === 12 && c.every((r) => r.falhas === 0), 'BD-13 · pagar_comissoes: todas as 12 voltam sem erro e com o total de R$ 13,65', detalheErros(c))
}

// ───────────────────────── cenário 2: clique duplo com uuids diferentes ─────────────────────────

async function cenarioDuplo() {
  console.log('\n# BD-13 · clique duplo: uuids diferentes, mesmo total esperado')
  const adm = await adminAuth()
  const colab = await novoColaborador('b', [5.5, 2.5])
  // cada sessão tem o próprio uuid (outro clique, outro envio): só o primeiro paga; os outros veem o total mudar (agora R$ 0,00)
  const rs = await rodarSessoes(Array.from({ length: 6 }, (_, i) => ({
    nome: `clique ${i + 1}`, auth: adm, iteracoes: 1, corpo: `begin perform public.pagar_comissoes(${q(colab)}::uuid, 8.00, ${q(randomUUID())}::uuid); end;`,
  })))
  const [p] = await consulta(`select (select count(*) from public.comissao_pagamentos where colaborador_id = ${q(colab)}::uuid and total > 0), (select coalesce(sum(total), 0) from public.comissao_pagamentos where colaborador_id = ${q(colab)}::uuid),
    (select count(*) from public.comissoes where colaborador_id = ${q(colab)}::uuid and situacao = 'paga');`)
  afirmar(sobreposicao(rs) > 0, `BD-13 · as 6 sessões rodaram ao mesmo tempo (sobreposição de ${Math.round(sobreposicao(rs))} ms)`)
  afirmar(rs.reduce((x, r) => x + r.ok, 0) === 1 && somaErros(rs).total_mudou === 5, 'BD-13 · pagar_comissoes: das 6 tentativas simultâneas exatamente 1 paga e 5 recebem total_mudou', detalheErros(rs))
  afirmar(Number(p[0]) === 1 && Number(p[1]) === 8 && Number(p[2]) === 2, 'BD-13 · pagar_comissoes: um pagamento de R$ 8,00 só, com as 2 comissões pagas uma vez', [`pagamentos ${p[0]}, soma ${p[1]}, comissões pagas ${p[2]}`])
}

// ───────────────────────── cenário 3: comissões entrando durante o pagamento ─────────────────────────

async function cenarioCorrida() {
  console.log('\n# BD-13 · pagar com o total esperado enquanto entram comissões novas: nada é pago sem ter sido visto')
  const adm = await adminAuth()
  const colab = await novoColaborador('c', [1.11])
  const base = proximoPedido + 100
  // o escritor insere 30 comissões novas, uma por commit (sem JWT: escreve direto, como o concluir_pedido); `i` é o contador de iterações da sessão
  const escritor = { nome: 'escritor', auth: '', iteracoes: 30, corpo: comissaoNova(colab, `1.37 + i * 0.01`, `${base} + i`) }
  // o pagador lê o total que "a tela viu" e logo depois paga com ele: se uma comissão entrou no meio, a RPC tem de recusar (total_mudou)
  const pagador = (n: string) => ({
    nome: n, auth: adm, iteracoes: 30,
    corpo: `declare t numeric; r numeric; begin
      select coalesce(sum(valor), 0) into t from public.comissoes where colaborador_id = ${q(colab)}::uuid and situacao = 'a_receber';
      r := public.pagar_comissoes(${q(colab)}::uuid, t);
      if r <> t then raise exception 'pagou % e a tela viu %', r, t; end if; end;`,
  })
  const rs = await rodarSessoes([escritor, pagador('pagador 1'), pagador('pagador 2')])
  const [v] = await consulta(`select
      (select count(*) from public.comissoes where colaborador_id = ${q(colab)}::uuid),
      (select coalesce(sum(valor), 0) from public.comissoes where colaborador_id = ${q(colab)}::uuid and situacao = 'paga'),
      (select coalesce(sum(total), 0) from public.comissao_pagamentos where colaborador_id = ${q(colab)}::uuid),
      (select count(*) from public.comissoes where colaborador_id = ${q(colab)}::uuid and situacao = 'paga' and pagamento_id is null),
      (select count(*) from (select p.id from public.comissao_pagamentos p left join public.comissoes cm on cm.pagamento_id = p.id where p.colaborador_id = ${q(colab)}::uuid
         group by p.id, p.total having coalesce(sum(cm.valor), 0) <> p.total) x);`)
  afirmar(sobreposicao(rs) > 0, `BD-13 · escritor e pagadores rodaram ao mesmo tempo (sobreposição de ${Math.round(sobreposicao(rs))} ms)`)
  afirmar(Number(v[0]) === 31 && rs[0].falhas === 0, 'BD-13 · as 30 comissões novas entraram (mais a primeira)', [`comissões ${v[0]}`, ...detalheErros(rs)])
  afirmar(Number(v[1]) === Number(v[2]), 'BD-13 · o que foi pago é exatamente a soma dos pagamentos gravados (nenhuma comissão paga sem ter sido vista)', [`pago ${v[1]}, soma dos pagamentos ${v[2]}`])
  afirmar(Number(v[3]) === 0 && Number(v[4]) === 0, 'BD-13 · cada pagamento fecha com a soma das suas comissões e nenhuma paga ficou sem pagamento', [`pagas sem pagamento ${v[3]}, pagamentos que não fecham ${v[4]}`])
  afirmar(rs.slice(1).every((r) => Object.keys(r.erros).every((k) => k === 'total_mudou')), 'BD-13 · a única recusa dos pagadores é total_mudou', detalheErros(rs))
  console.log(`# ${rs[1].ok + rs[2].ok} pagamentos feitos, ${(rs[1].erros.total_mudou ?? 0) + (rs[2].erros.total_mudou ?? 0)} recusados por total_mudou`)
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

  const sonda = await psql(`select 'conectado', to_regclass('public.comissao_pagamentos') is not null;`, 60_000)
  if (!sonda.saida.includes('conectado')) {
    const semBanco = /does not exist/.test(sonda.erros)
    console.log(semBanco ? `NÃO TESTÁVEL: o banco ${cfg.banco} não existe (rode scripts/db/recriar-teste.sh)` : `Sem acesso ao banco:\n${sonda.erros.trim()}`)
    return semBanco ? (estrito ? 1 : 0) : 2
  }
  if (!/conectado\|t/.test(sonda.saida)) {
    console.log('NÃO TESTÁVEL: falta a migração 1080 no banco de teste (DB_NAME=pdv_teste scripts/db/aplicar.sh)')
    return estrito ? 1 : 0
  }

  try {
    if (rodar('uuid')) await cenarioUuid()
    if (rodar('duplo')) await cenarioDuplo()
    if (rodar('corrida')) await cenarioCorrida()
  } finally {
    await limpar()
  }

  console.log(`\n1..${numeroTeste}`)
  console.log(`Concorrência: ${numeroTeste - falhas} passaram, ${falhas} falharam · banco ${cfg.banco} (colaborador, pedidos, comissões e contas do teste foram apagados)`)
  return falhas > 0 ? 1 : 0
}

principal(process.argv.slice(2)).then(
  (codigo) => process.exit(codigo),
  (erro) => {
    console.error(erro instanceof Error ? erro.message : erro)
    process.exit(2)
  },
)
