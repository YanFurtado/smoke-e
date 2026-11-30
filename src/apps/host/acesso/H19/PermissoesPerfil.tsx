// Permissões por perfil: limite de desconto e funções liberadas de cada perfil.
// Tablet e computador: uma grade com os cinco perfis lado a lado. Celular: escolhe o perfil e liga/desliga.
import { memo, useState } from 'react'
import { Campo, Chave, cx, Filtros, Marcacao, useTamanho } from '@/ui'
import { agruparPorArea, textoLimite } from './regras'
import type { DadosH19, PerfilH19 } from './tipos'

export interface RascunhoPerfil {
  chaves: string[]
  /** Como foi digitado ("7,5"); validado ao salvar. */
  limite: string
}

export interface PermissoesPerfilProps {
  dados: DadosH19
  rascunho: Record<string, RascunhoPerfil>
  errosLimite: Record<string, string | undefined>
  aoMarcar: (perfilId: string, chave: string, ligada: boolean) => void
  aoMudarLimite: (perfilId: string, valor: string) => void
}

function useAreas(dados: DadosH19) {
  const grupos = agruparPorArea(dados.permissoes)
  const [area, setArea] = useState('todas')
  const visiveis = area === 'todas' ? grupos : grupos.filter((g) => g.area === area)
  const filtros = (
    <Filtros
      rotulo="Área das funções"
      ativo={area}
      aoMudar={setArea}
      opcoes={[{ id: 'todas', rotulo: 'Todas', contagem: dados.permissoes.length }, ...grupos.map((g) => ({ id: g.area, rotulo: g.titulo, contagem: g.itens.length }))]}
    />
  )
  return { visiveis, filtros }
}

export const PermissoesPerfil = memo(function PermissoesPerfil(props: PermissoesPerfilProps) {
  const tamanho = useTamanho()
  return tamanho === 'celular' ? <PerfilCelular {...props} /> : <PerfilGrade {...props} />
})

function PerfilGrade({ dados, rascunho, errosLimite, aoMarcar, aoMudarLimite }: PermissoesPerfilProps) {
  const { visiveis, filtros } = useAreas(dados)
  const perfis = dados.perfis
  const grade = `minmax(0,1fr) repeat(${perfis.length}, 72px)`
  const marcado = (p: PerfilH19, chave: string) => p.eh_administrador || (rascunho[p.id]?.chaves ?? []).includes(chave)

  return (
    <div className="flex flex-col gap-4">
      {filtros}
      <div role="table" aria-label="Permissões por perfil" className="overflow-hidden rounded-cartao border border-linha bg-cartao">
        <div role="rowgroup">
          <div role="row" className="grid min-h-14 items-center gap-x-1.5 border-b border-linha px-5" style={{ gridTemplateColumns: grade }}>
            <div role="columnheader" className="text-meta text-apagado">
              Função
            </div>
            {perfis.map((p) => (
              <div role="columnheader" key={p.id} className={cx('text-center text-meta leading-4', p.eh_administrador ? 'text-tinta' : 'text-secundario')}>
                {p.nome}
              </div>
            ))}
          </div>
        </div>
        <div role="rowgroup" className="px-5">
          <div role="row" className="grid min-h-12 items-center gap-x-1.5 border-b border-linha py-1.5" style={{ gridTemplateColumns: grade }}>
            <div role="rowheader" className="text-corpo text-tinta">
              Limite de desconto
            </div>
            {perfis.map((p) => (
              <div role="cell" key={p.id} className="flex justify-center">
                {p.eh_administrador ? (
                  <span className="whitespace-nowrap font-mono text-meta text-secundario">{textoLimite(p.limite_desconto, true)}</span>
                ) : (
                  <Campo
                    aria-label={`Limite de desconto · ${p.nome}`}
                    className="w-[72px]"
                    mono
                    inputMode="decimal"
                    sufixo="%"
                    value={rascunho[p.id]?.limite ?? ''}
                    onChange={(e) => aoMudarLimite(p.id, e.target.value)}
                    aria-invalid={errosLimite[p.id] ? true : undefined}
                  />
                )}
              </div>
            ))}
          </div>
          {Object.entries(errosLimite).some(([, v]) => v) && (
            <p role="alert" className="border-b border-linha py-2 text-meta text-erro">
              {Object.values(errosLimite).find(Boolean)}
            </p>
          )}
          {visiveis.map((g) => (
            <div role="rowgroup" key={g.area} aria-label={g.titulo}>
              <div role="row" className="flex h-9 items-end pb-1.5">
                <span role="rowheader" className="text-meta text-apagado">
                  {g.titulo}
                </span>
              </div>
              {g.itens.map((pm) => (
                <div role="row" key={pm.chave} className="grid min-h-10 items-center gap-x-1.5 border-t border-linha" style={{ gridTemplateColumns: grade }}>
                  <div role="rowheader" className="py-2 text-celula text-tinta">
                    {pm.descricao}
                  </div>
                  {perfis.map((p) => (
                    <div role="cell" key={p.id} className="flex justify-center">
                      <Marcacao
                        rotulo={<span className="sr-only">{`${pm.descricao} · ${p.nome}`}</span>}
                        className="gap-0"
                        checked={marcado(p, pm.chave)}
                        disabled={p.eh_administrador}
                        onChange={(e) => aoMarcar(p.id, pm.chave, e.target.checked)}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="border-t border-linha px-5 py-3 text-meta text-apagado">
          Administrador: tudo liberado sempre. Função sem permissão pede a senha de quem tem; quem tem passa direto
        </p>
      </div>
    </div>
  )
}

function PerfilCelular({ dados, rascunho, errosLimite, aoMarcar, aoMudarLimite }: PermissoesPerfilProps) {
  const { visiveis, filtros } = useAreas(dados)
  const [perfilId, setPerfilId] = useState(() => dados.perfis.find((p) => p.codigo === 'operador_caixa')?.id ?? dados.perfis[0]?.id ?? '')
  const p = dados.perfis.find((x) => x.id === perfilId) ?? dados.perfis[0]
  if (!p) return null
  const marcado = (chave: string) => p.eh_administrador || (rascunho[p.id]?.chaves ?? []).includes(chave)

  return (
    <div className="flex flex-col gap-4">
      <Filtros rotulo="Perfil" ativo={p.id} aoMudar={setPerfilId} opcoes={dados.perfis.map((x) => ({ id: x.id, rotulo: x.nome }))} />
      {filtros}
      <div className="flex flex-col rounded-cartao border border-linha bg-cartao px-4">
        <div className="flex min-h-14 items-center justify-between gap-3 border-b border-linha py-2">
          <span className="text-corpo text-tinta">Limite de desconto</span>
          {p.eh_administrador ? (
            <span className="font-mono text-celula text-secundario">Sem limite</span>
          ) : (
            <Campo
              aria-label={`Limite de desconto · ${p.nome}`}
              className="w-24"
              mono
              inputMode="decimal"
              sufixo="%"
              value={rascunho[p.id]?.limite ?? ''}
              onChange={(e) => aoMudarLimite(p.id, e.target.value)}
              aria-invalid={errosLimite[p.id] ? true : undefined}
            />
          )}
        </div>
        {errosLimite[p.id] && (
          <p role="alert" className="border-b border-linha py-2 text-meta text-erro">
            {errosLimite[p.id]}
          </p>
        )}
        {visiveis.map((g) => (
          <div key={g.area} className="flex flex-col">
            <span className="pb-1 pt-4 text-meta text-apagado">{g.titulo}</span>
            {g.itens.map((pm) => (
              <Chave
                key={pm.chave}
                className="w-full flex-row-reverse justify-between border-t border-linha py-2.5"
                rotulo={pm.descricao}
                ligada={marcado(pm.chave)}
                desativada={p.eh_administrador}
                aoMudar={(v) => aoMarcar(p.id, pm.chave, v)}
              />
            ))}
          </div>
        ))}
        <p className="border-t border-linha py-3 text-meta text-apagado">
          {p.eh_administrador ? 'Administrador: tudo liberado sempre' : 'Função sem permissão pede a senha de quem tem'}
        </p>
      </div>
    </div>
  )
}
