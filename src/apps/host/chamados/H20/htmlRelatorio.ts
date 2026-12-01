// Relatório dos chamados concluídos (página A4 para imprimir). Uma só fonte: o mesmo HTML aparece na pré-visualização
// (iframe) e na impressão. Datas na hora do servidor, no fuso da loja.
import { dataBr, dataCompleta, duracao, indicadores, minutosAteConcluir, type Chamado, type Periodo } from './regras'

export interface DadosRelatorio {
  loja: string
  usuario: string
  periodo: Periodo
  emitidoEm: string
  chamados: Chamado[]
}

const esc = (s: string | null | undefined) =>
  (s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

export function htmlRelatorio(d: DadosRelatorio): string {
  const ind = indicadores(d.chamados)
  const max = Math.max(1, ...ind.porCategoria.map((x) => x.contagem))
  const linhas = [...d.chamados].sort((a, b) => ((a.concluido_em ?? '') < (b.concluido_em ?? '') ? 1 : -1))
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Chamados concluídos</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font: 11px/1.45 -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #1c1b18; margin: 0; padding: 16px; }
  h1 { font-size: 18px; margin: 0 0 2px; font-weight: 600; }
  .sub { color: #55534d; margin-bottom: 14px; }
  .quadros { display: flex; gap: 10px; margin-bottom: 14px; }
  .quadro { flex: 1; border: 1px solid #cfcdc6; border-radius: 6px; padding: 8px 10px; }
  .quadro b { display: block; font-size: 18px; font-weight: 600; }
  .quadro span { color: #55534d; }
  h2 { font-size: 12px; margin: 14px 0 6px; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 4px 6px; border-bottom: 1px solid #e3e1da; vertical-align: top; }
  th { color: #55534d; font-weight: 500; border-bottom-color: #aaa79e; }
  td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .barra { display: flex; align-items: center; gap: 8px; margin: 3px 0; }
  .barra .nome { width: 90px; }
  .barra .trilha { flex: 1; background: #eeece6; height: 10px; border-radius: 3px; }
  .barra .trilha i { display: block; height: 10px; background: #134a52; border-radius: 3px; }
  .barra .valor { width: 28px; text-align: right; font-variant-numeric: tabular-nums; }
  .vazio { color: #55534d; padding: 12px 0; }
  tr { break-inside: avoid; }
</style></head><body>
<h1>Chamados concluídos</h1>
<div class="sub">Período de ${dataBr(d.periodo.de)} a ${dataBr(d.periodo.ate)} · Loja ${esc(d.loja)} · Usuário ${esc(d.usuario)} · Emitido em ${esc(dataCompleta(d.emitidoEm))}</div>
<div class="quadros">
  <div class="quadro"><b>${ind.total}</b><span>Concluídos no período</span></div>
  <div class="quadro"><b>${esc(duracao(ind.tempoMedioMin))}</b><span>Tempo médio até concluir</span></div>
  <div class="quadro"><b>${esc(ind.categoriaTop?.categoria ?? '-')}</b><span>Categoria mais frequente</span></div>
</div>
<h2>Por categoria</h2>
${ind.porCategoria.length ? ind.porCategoria.map((x) => `<div class="barra"><span class="nome">${esc(x.categoria)}</span><span class="trilha"><i style="width:${Math.round((x.contagem / max) * 100)}%"></i></span><span class="valor">${x.contagem}</span></div>`).join('') : '<div class="vazio">Nenhum chamado concluído no período.</div>'}
<h2>Chamados</h2>
${
  linhas.length
    ? `<table><thead><tr><th>Concluído em</th><th>Categoria</th><th>Assunto</th><th>De para</th><th class="n">Tempo</th></tr></thead><tbody>${linhas
        .map(
          (c) =>
            `<tr><td>${esc(dataCompleta(c.concluido_em))}</td><td>${esc(c.categoria)}</td><td>${esc(c.titulo)}</td><td>${esc(c.aberto_por)} para ${esc(c.para)}</td><td class="n">${esc(duracao(minutosAteConcluir(c)))}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '<div class="vazio">Nenhum chamado concluído no período.</div>'
}
</body></html>`
}
