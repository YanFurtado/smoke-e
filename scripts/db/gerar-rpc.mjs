#!/usr/bin/env node
// Gera os wrappers tipados de src/lib/rpc/<área>.ts e o src/lib/rpc/README.md a partir do banco da VPS.
// Fonte da verdade: o comentário de cada função (comment on function … is 'area=…; telas=…; situacao=…; retorno=…; descrição').
// Rode depois de scripts/db/tipos.sh. Uso: node scripts/db/gerar-rpc.mjs
// DB_NAME=pdv_teste node scripts/db/gerar-rpc.mjs   lê do banco de testes (migração ainda não aplicada no banco principal)

import { execFileSync } from 'node:child_process'
import { writeFileSync, readdirSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SSH_HOST = process.env.SSH_HOST || 'smokehousevps'
const DB_CONTAINER = process.env.DB_CONTAINER || 'apps_supabase-db-1'
const DB_NAME = process.env.DB_NAME || 'postgres'
if (!/^[A-Za-z0-9_]+$/.test(DB_NAME)) throw new Error(`DB_NAME inválido: ${DB_NAME}`)
const pasta = join(raiz, 'src', 'lib', 'rpc')

function sql(q) {
  return execFileSync('ssh', [SSH_HOST, `docker exec -i ${DB_CONTAINER} psql -U postgres -d ${DB_NAME} -At -X`], { input: q }).toString().trim()
}

const funcoes = JSON.parse(sql(`
select coalesce(json_agg(json_build_object(
  'nome', p.proname,
  'comentario', obj_description(p.oid, 'pg_proc'),
  'args', pg_get_function_arguments(p.oid),
  'resultado', pg_get_function_result(p.oid),
  'tabela', p.proretset,
  'publico', has_function_privilege('anon', p.oid, 'execute'),
  'servico', not has_function_privilege('authenticated', p.oid, 'execute')
) order by p.proname), '[]')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f';`))

const permissoes = JSON.parse(sql(`
select coalesce(json_agg(json_build_object('chave', pm.chave, 'area', pm.area, 'descricao', pm.descricao, 'tipo_senha', pm.tipo_senha,
  'perfis', (select coalesce(json_agg(pf.nome order by pf.ordem), '[]') from public.perfil_permissoes pp join public.perfis pf on pf.id = pp.perfil_id where pp.chave = pm.chave))
  order by pm.ordem), '[]') from public.permissoes pm;`))

// Funções que devolvem uma linha só (returns table de uma linha): o wrapper devolve o objeto, não a lista.
const LINHA_UNICA = new Set([
  'lancar_item', 'finalizar_venda', 'alterar_preco_item', 'loja_criar_pedido', 'colaborador_entrar', 'proxima_nfce', 'ticket_troca',
  'estoque_contagens', 'clientes_contagens', 'registrar_venda_offline',
])
// Devolvem uma linha ou nenhuma: o wrapper devolve o objeto ou null.
const LINHA_OPCIONAL = new Set(['loja_pedido_por_uuid'])
const ARQUIVO_AREA = { base: 'acesso', relatorios: 'retaguarda' }

const camel = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase())
function lerComentario(c) {
  const meta = {}
  let desc = ''
  for (const parte of (c || '').split('; ')) {
    const m = parte.match(/^([a-z_]+)=(.*)$/)
    if (m && !desc) meta[m[1]] = m[2]
    else desc = desc ? `${desc}; ${parte}` : parte
  }
  return { ...meta, descricao: desc }
}

const porArea = {}
const linhasReadme = []
for (const f of funcoes) {
  const m = lerComentario(f.comentario)
  if (!m.area) throw new Error(`função sem comentário de contrato: ${f.nome}`)
  const arq = ARQUIVO_AREA[m.area] || m.area
  ;(porArea[arq] ||= []).push({ ...f, ...m })
  const acesso = f.publico ? 'público (anon)' : f.servico ? 'só serviço' : 'logado'
  linhasReadme.push(`| \`${f.nome}\` | \`${camel(f.nome)}\` | ${m.area} | ${(m.telas || '').replace(/,/g, ', ')} | ${m.situacao || '?'} | ${acesso} | ${m.descricao.replace(/\|/g, '\\|')} |`)
}

for (const nome of readdirSync(pasta)) {
  if (/^[a-z]+\.ts$/.test(nome) && !['index.ts'].includes(nome) && !nome.startsWith('_')) unlinkSync(join(pasta, nome))
}

// Ações cuja senha é a do administrador (permissoes.tipo_senha): o texto de "senha incorreta" do autorizar muda.
const acoesAdministrador = permissoes.filter((p) => p.tipo_senha === 'administrador').map((p) => p.chave).sort()
const preambuloAcesso = `/** Ações que pedem a senha do administrador (texto de "senha incorreta" diferente). Vem de permissoes.tipo_senha. */\nconst ACOES_SENHA_ADMINISTRADOR = new Set<string>([\n${acoesAdministrador.map((a) => `  '${a}',`).join('\n')}\n])`

const retornos = new Set()
const indice = []
for (const [arq, lista] of Object.entries(porArea).sort()) {
  const usados = new Set()
  const corpo = lista.map((f) => {
    const nomeTs = camel(f.nome)
    const semArgs = f.args.trim() === ''
    const todosOpcionais = !semArgs && f.args.split(', ').every((a) => /DEFAULT/i.test(a))
    const assinaturaArgs = semArgs ? '' : `args${todosOpcionais ? '?' : ''}: Args<'${f.nome}'>`
    const passa = semArgs ? 'undefined' : 'args'
    let tipo = `Retorno<'${f.nome}'>`
    let expr = `chamar('${f.nome}', ${passa})`
    if (f.retorno) {
      usados.add(f.retorno)
      retornos.add(f.retorno)
      tipo = LINHA_OPCIONAL.has(f.nome) ? `${f.retorno} | null` : LINHA_UNICA.has(f.nome) ? `${f.retorno}` : f.tabela ? `${f.retorno}[]` : f.retorno
      expr = LINHA_UNICA.has(f.nome) ? `primeira(await chamar('${f.nome}', ${passa}))` : `(await chamar('${f.nome}', ${passa})) as unknown`
      expr = LINHA_OPCIONAL.has(f.nome) ? `((await chamar('${f.nome}', ${passa})) as unknown as ${f.retorno}[])[0] ?? null`
        : LINHA_UNICA.has(f.nome) ? `${expr} as unknown as ${tipo}` : `${expr} as ${tipo}`
    } else if (LINHA_UNICA.has(f.nome)) {
      tipo = `Retorno<'${f.nome}'>[number]`
      expr = `primeira(await chamar('${f.nome}', ${passa}))`
    } else {
      expr = `await chamar('${f.nome}', ${passa})`
    }
    let extra = ''
    if (f.nome === 'registrar_venda_offline') {
      extra = `\n  const linha = ${expr}\n  if (linha.pendente) throw new ErroRpc('venda_offline_pendente', linha.erro ?? 'Venda offline pendente de decisão')\n  return linha`
    }
    if (f.nome === 'colaborador_entrar') {
      extra = `\n  const linha = ${expr}\n  if (linha.erro) throw new ErroRpc(linha.erro === 'PIN incorreto' ? 'pin_incorreto' : 'muitas_tentativas', linha.erro)\n  return linha`
    }
    if (f.nome === 'autorizar') {
      // Senha errada: o banco devolve null (grava a tentativa em vez de lançar: exceção desfaria o registro). Aqui vira o ErroRpc de sempre.
      extra = `\n  const token = await chamar('autorizar', args)\n  if (token == null) throw new ErroRpc('senha_incorreta', ACOES_SENHA_ADMINISTRADOR.has(args.p_acao) ? 'Senha do administrador incorreta' : 'Senha incorreta')\n  return token`
    }
    if (f.nome === 'abrir_caixa') {
      extra = `\n  const caixaId = await chamar('abrir_caixa', args)\n  if (caixaId == null) throw new ErroRpc('senha_incorreta', 'Senha incorreta')\n  return caixaId`
    }
    const doc = `/** ${f.descricao}\n * Telas: ${f.telas || '—'} · ${f.situacao === 'nao_implementada' ? 'NÃO IMPLEMENTADA (o banco responde nao_implementado)' : 'situação: ' + (f.situacao || '?')}${f.publico ? ' · público (anon)' : f.servico ? ' · só service_role' : ''} */`
    return extra
      ? `${doc}\nexport async function ${nomeTs}(${assinaturaArgs}): Promise<${tipo}> {${extra}\n}`
      : `${doc}\nexport async function ${nomeTs}(${assinaturaArgs}): Promise<${tipo}> {\n  return ${expr}\n}`
  })
  const imports = [`import { chamar, primeira, ErroRpc, type Args, type Retorno } from './_base'`]
  if (usados.size) imports.push(`import type { ${[...usados].sort().join(', ')} } from './tipos-retorno'`)
  writeFileSync(join(pasta, `${arq}.ts`), `// Gerado por scripts/db/gerar-rpc.mjs a partir dos comentários das funções no banco. Não editar à mão.\n/* eslint-disable */\n${imports.join('\n')}\n\nvoid ErroRpc\nvoid primeira\n\n${arq === 'acesso' ? preambuloAcesso + '\n\n' : ''}${corpo.join('\n\n')}\n`)
  indice.push(`export * from './${arq}'`)
}
writeFileSync(join(pasta, 'index.ts'), `// Gerado por scripts/db/gerar-rpc.mjs. Não editar à mão.\nexport * from './_base'\nexport type * from './tipos-retorno'\n${indice.join('\n')}\n`)

const tabelaPerm = permissoes.map((p) => `| \`${p.chave}\` | ${p.descricao} | ${p.tipo_senha} | ${p.perfis.join(', ')} |`).join('\n')
const prontas = funcoes.filter((f) => lerComentario(f.comentario).situacao === 'pronta').length
const naoImpl = funcoes.filter((f) => lerComentario(f.comentario).situacao === 'nao_implementada').map((f) => `\`${f.nome}\``)

writeFileSync(join(pasta, 'README.md'), `# Contrato com o banco (src/lib/rpc)

Gerado por \`scripts/db/gerar-rpc.mjs\` a partir do banco da VPS. **Não editar à mão**: a fonte é o comentário de cada função em \`supabase/migrations/\`.
Dono: \`pdv-banco\`. Mudança de assinatura passa pelo orquestrador.

## Como usar

\`\`\`ts
import { finalizarVenda, autorizar, ErroRpc } from '@/lib/rpc'

try {
  const r = await finalizarVenda({ p_venda_id, p_pagamentos: [{ forma_id, valor: 50 }], p_desconto: 0 })
  // r.numero, r.troco ...
} catch (e) {
  if (e instanceof ErroRpc && e.codigo === 'senha_supervisor') {
    const token = await autorizar({ p_acao: 'venda.desconto_acima_limite', p_autorizador_id, p_senha, p_motivo: 'Desconto de 8% acima do limite de 5%' })
    // repete a chamada com p_token_desconto: token
  } else if (e instanceof ErroRpc) {
    mostrar(e.message) // texto da especificação, ex.: "Há venda em andamento", "Senha incorreta"
  }
}
\`\`\`

- Os argumentos têm os nomes do banco (\`p_...\`) e são tipados por \`src/lib/supabase/tipos.ts\` (gerado por \`scripts/db/tipos.sh\`).
- **Erros**: toda recusa de regra vem como \`ErroRpc\` com \`message\` = texto para a tela (da especificação) e \`codigo\` = código estável (\`senha_incorreta\`, \`muitas_tentativas\`, \`venda_em_andamento\`, \`sem_estoque_frente\`, \`caixa_fechado\`, \`senha_supervisor\`, \`senha_administrador\`, \`nao_implementado\`…). Erros de rede, sessão e banco também viram \`ErroRpc\` (\`sem_conexao\`, \`sessao_expirada\`, \`sem_permissao\`, \`repetido\`, \`valor_invalido\`).
- **Senha de outro usuário** (D09): a RPC sensível recusa com \`senha_supervisor\` ou \`senha_administrador\` (\`detail\` = a chave da permissão). A tela pede quem autoriza (\`autorizadores({ p_acao })\`) e a senha, chama \`autorizar(...)\` e repete a RPC com o token (uso único, 2 minutos). Quem já tem a permissão passa direto. Tudo fica em \`autorizacoes\` (quem fez, quem autorizou, ação, registro, hora do servidor).
- **Tentativas de senha** (\`autorizar\` e \`abrir_caixa\`): senha errada vem como \`ErroRpc('senha_incorreta')\` ("Senha incorreta", ou "Senha do administrador incorreta" nas ações de senha do administrador). O banco devolve \`null\` em vez de lançar, para a tentativa ficar gravada (exceção desfaz a transação), e o wrapper converte: a tela não muda. 5 erros em 15 minutos no mesmo par (quem pede, de quem é a senha), ou 10 do mesmo solicitante em qualquer alvo, bloqueiam com \`muitas_tentativas\` ("Muitas tentativas. Aguarde 15 minutos"), e a resposta bloqueada nem confere a senha. Vale para quem chamar a RPC direto: um \`null\` passado como token é recusado ("pede a senha do supervisor").
- **Idempotência**: \`sangria\`, \`suprimento\`, \`lancar_credito_cliente\`, \`pagar_conta\`, \`salvar_conta_pagar\` (só na criação), \`pagar_comissoes\` (e as de estoque e baixa) aceitam \`p_uuid_local\`. Gere o uuid uma vez por operação e reenvie o mesmo depois de resposta perdida: volta o que já foi feito, sem lançar de novo e sem pedir o token outra vez. O mesmo uuid com outros dados é recusado (\`uuid_local_em_uso\`).
- **Total conferido** (\`pagar_comissoes\`): mande em \`p_total_esperado\` o total que o dono viu na tela. Se o total a receber mudou (comissão nova entre a tela e o clique), o banco recusa com \`total_mudou\` e não paga nada; o total de agora vem em \`ErroRpc.detalhe\`. A tela mostra o novo total e o dono confirma de novo, com um uuid novo.
- **Senha** = a senha do login (Auth). Quem ainda não tem conta no Auth (usuário de teste, usuário novo do H19) usa a senha local só para Abrir caixa e autorizar.
- **Hora**: nunca mande data/hora de "agora" ou "hoje". O banco usa \`agora()\` (fuso America/Recife). Datas que são escolha do operador (vencimento do prazo, período de relatório) vão como \`'AAAA-MM-DD'\` e são validadas contra a data do servidor.
- **Leitura direta**: telas podem ler tabelas com \`supabase.from('...').select()\`; a RLS só devolve as lojas que o usuário pode ver. Escrita direta em tabela não existe: tudo por RPC.
- **Site (anon)**: só as RPCs marcadas "público (anon)" abaixo. Nenhuma tabela é legível sem login.

## Tempo real (BD-07)

Publicadas no Realtime: \`vendas\`, \`venda_itens\`, \`reservas\`, \`caixas\`, \`estoque_saldos\`, \`pedidos_site\` (réplica completa, a RLS filtra por loja).
Canal por loja, com Presence para saber quem está em qual terminal:

\`\`\`ts
const canal = supabase.channel(\`loja:\${lojaId}\`, { config: { presence: { key: terminalId } } })
for (const tabela of ['vendas', 'reservas', 'caixas', 'estoque_saldos']) {
  canal.on('postgres_changes', { event: '*', schema: 'public', table: tabela, filter: \`loja_id=eq.\${lojaId}\` }, (m) => atualizar(tabela, m))
}
canal.on('presence', { event: 'sync' }, () => setTerminais(canal.presenceState()))
canal.subscribe(async (s) => { if (s === 'SUBSCRIBED') await canal.track({ terminal: terminalId, usuario: nome }) })
\`\`\`

\`venda_itens\` não tem \`loja_id\`: filtre por \`venda_id=eq.<id>\` quando precisar do cupom ao vivo. Os itens reservados por outro terminal aparecem em \`reservas\` (venda × produto × quantidade); o disponível é \`disponivel_frente(produto, loja)\`.

## Permissões (chaves para \`rota.tsx\`)

\`tipo_senha\` = de quem é a senha pedida quando o usuário não tem a permissão. O administrador principal tem tudo sempre.

| Chave | Função | Senha de | Perfis com a permissão por padrão |
|---|---|---|---|
${tabelaPerm}

## RPCs (${funcoes.length}: ${prontas} prontas)

Não implementadas (assinatura final, o banco responde \`nao_implementado\`): ${naoImpl.join(', ') || 'nenhuma'}.

| RPC | Wrapper | Área | Telas | Situação | Acesso | O que faz |
|---|---|---|---|---|---|---|
${linhasReadme.join('\n')}
`)

console.log(`${funcoes.length} RPCs, ${Object.keys(porArea).length} arquivos de área, README com ${permissoes.length} permissões.`)
console.log('Tipos de retorno usados:', [...retornos].sort().join(', '))
