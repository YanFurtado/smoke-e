// fiscal-emitir: emite a NFC-e de uma venda finalizada (FS-01, FS-06, FS-07).
//
// Fluxo: usuário do JWT → fiscal_preparar_emissao (como o usuário: confere a loja e nfce.vender,
// monta o payload com IBS/CBS e Lei 12.741 gravados por item, hora do servidor) → segredos
// cifrados + .pfx (service_role) → nfe-service /v1/nfce/emitir → XML e DANFE no Storage →
// nfce_atualizar (service_role). A série e o número já vieram do banco (série do terminal, P8).
import type { EmitirSaida, PreparoEmissao, SituacaoNfce } from '../fiscal-comum/contrato.ts'
import { credenciaisDaLoja } from '../fiscal-comum/credenciais.ts'
import { BUCKET_FISCAL, statusDoErroRpc, type Deps } from '../fiscal-comum/deps.ts'
import { caminhoArquivo, deBase64, erro } from '../fiscal-comum/http.ts'
import { validarEmitir } from '../fiscal-comum/validar.ts'

export async function emitir(deps: Deps, corpo: unknown): Promise<{ status: number; corpo: unknown }> {
  const usuario = await deps.usuario()
  if (!usuario) return erro(401, 'não autenticado')
  const v = validarEmitir(corpo)
  if (!v.ok) return erro(422, 'dados inválidos', { erros: v.erros })

  const prep = await deps.rpcUsuario<PreparoEmissao>('fiscal_preparar_emissao', {
    p_nfce_id: v.valor.nfce_id,
    p_contingencia: v.valor.contingencia ?? null,
  })
  if (prep.error || !prep.data) {
    const e = prep.error ?? { message: 'preparo da NFC-e vazio' }
    return erro(statusDoErroRpc(e), e.message)
  }
  const p = prep.data

  const cred = await credenciaisDaLoja(deps, p.loja_id)
  if (!cred.ok) return erro(422, 'emissão bloqueada', { erros: cred.erros, codigo: 'sem_certificado' })

  const r = await deps.servico('/v1/nfce/emitir', { ...p.payload, ...cred.blocos })

  const base: EmitirSaida = {
    nfce_id: p.nfce_id, situacao: 'sem_resposta', serie: p.serie, numero: p.numero, chave: null, protocolo: null,
    cstat: null, motivo: null, xml_path: null, danfe_path: null, tp_emis: v.valor.contingencia ? 9 : 1, avisos: [],
  }

  if (r.status === 0) {
    // Serviço interno fora: a nota fica pendente com o mesmo número; o caixa pode pedir contingência.
    await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'pendente', p_xmotivo: String(r.corpo.erro ?? '') })
    return { status: 504, corpo: { ...base, motivo: String(r.corpo.erro ?? 'sem resposta') } }
  }
  if (r.status === 422) {
    // Recusado antes da SEFAZ (cadastro, pagamentos, transmissão desligada). P15: a venda continua e o
    // gerente corrige o produto no HOST; o número não é gasto na SEFAZ.
    const erros = Array.isArray(r.corpo.erros) ? (r.corpo.erros as string[]) : [String(r.corpo.erro ?? 'recusado')]
    const desligada = erros.some((m) => /desligada|bloqueada/.test(m))
    // Recusa de cadastro: com certeza não foi à SEFAZ, então a nota passa a 'rejeitada' (revisão do N07): só assim ela
    // pode ser abandonada (abandonar_nfce_rejeitada só vale para rejeitada) e sai da fila do cron das 'pendente'.
    // Transmissão desligada continua 'pendente': o cron transmite quando ligarem.
    if (!desligada) await deps.rpcServico('nfce_atualizar', { p_nfce_id: p.nfce_id, p_situacao: 'rejeitada', p_xmotivo: erros.join(' | ').slice(0, 500) })
    return erro(422, 'NFC-e recusada antes da SEFAZ', { erros, codigo: desligada ? 'transmissao_desligada' : 'cadastro' })
  }
  if (r.status !== 200) return erro(502, 'falha no serviço fiscal', { erros: [String(r.corpo.erro ?? `HTTP ${r.status}`)] })

  const c = r.corpo as Record<string, unknown>
  const situacao = String(c.situacao ?? 'sem_resposta') as SituacaoNfce
  const chave = typeof c.chave === 'string' ? c.chave : null
  const saida: EmitirSaida = {
    ...base,
    situacao,
    chave,
    protocolo: (c.protocolo as string) || null,
    cstat: (c.cstat as string) || null,
    motivo: (c.motivo as string) || null,
    avisos: Array.isArray(c.avisos) ? (c.avisos as string[]) : [],
  }

  // Guarda o XML que vale (autorizado, contingência ou denegado) e o DANFE.
  const xmlB64 = (c.xml_base64 as string) || null
  if (chave && xmlB64 && ['autorizada', 'contingencia', 'denegada'].includes(situacao)) {
    const caminho = caminhoArquivo(p.loja_codigo, deps.agora(), chave, 'nfce', 'xml')
    if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(xmlB64), 'application/xml')) saida.xml_path = caminho
  }
  const danfeB64 = (c.danfe_pdf_base64 as string) || null
  if (chave && danfeB64) {
    const caminho = caminhoArquivo(p.loja_codigo, deps.agora(), chave, 'danfe', 'pdf')
    if (await deps.gravar(BUCKET_FISCAL, caminho, deBase64(danfeB64), 'application/pdf')) saida.danfe_path = caminho
  }

  const situacaoBanco = situacao === 'sem_resposta' ? 'pendente' : situacao
  await deps.rpcServico('nfce_atualizar', {
    p_nfce_id: p.nfce_id,
    p_situacao: situacaoBanco,
    p_chave: chave,
    p_protocolo: saida.protocolo,
    p_cstat: saida.cstat,
    p_xmotivo: saida.motivo,
    p_tp_emis: saida.tp_emis,
    p_xml_path: saida.xml_path,
    p_danfe_path: saida.danfe_path,
    p_tributos_aprox: (c.tributos_aprox as { total?: string } | null)?.total ?? null,
  })
  // Valores de IBS/CBS por item com a versão das tabelas (FS-07): o banco confere com o que gravou.
  if (Array.isArray(c.itens)) {
    await deps.rpcServico('fiscal_registrar_tributos', { p_nfce_id: p.nfce_id, p_itens: c.itens, p_totais: c.ibscbs ?? null })
  }

  const status = situacao === 'sem_resposta' ? 504 : 200
  return { status, corpo: saida }
}
