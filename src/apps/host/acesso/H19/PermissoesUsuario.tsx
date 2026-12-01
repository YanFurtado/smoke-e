// Permissões por usuário: ajustes próprios sobre o padrão do perfil. Marcar diferente do perfil vira ajuste
// ("liberada além do perfil" ou "tirada do perfil"); voltar ao valor do perfil tira o ajuste.
import { useState } from 'react'
import { Aviso, CampoSelecao, Chave, cx, Filtros, Marcacao, useTamanho } from '@/ui'
import { agruparPorArea, perfilTem, textoTipoSenha } from './regras'
import type { AjustesUsuario, DadosH19, UsuarioH19 } from './tipos'

export interface PermissoesUsuarioProps {
  dados: DadosH19
  usuario: UsuarioH19 | null
  /** null enquanto carrega os ajustes do usuário. */
  ajustes: AjustesUsuario | null
  aoEscolherUsuario: (id: string) => void
  aoMarcar: (chave: string) => void
}

function origem(ajuste: boolean | undefined, doPerfil: boolean, principal: boolean): { texto: string; ajustado: boolean } {
  if (principal) return { texto: 'Administrador principal', ajustado: false }
  if (ajuste === undefined) return { texto: 'Padrão do perfil', ajustado: false }
  if (ajuste === doPerfil) return { texto: 'Ajuste igual ao perfil', ajustado: true }
  return { texto: ajuste ? 'Liberada além do perfil' : 'Tirada do perfil', ajustado: true }
}

export function PermissoesUsuario({ dados, usuario, ajustes, aoEscolherUsuario, aoMarcar }: PermissoesUsuarioProps) {
  const tamanho = useTamanho()
  const grupos = agruparPorArea(dados.permissoes)
  const [area, setArea] = useState('todas')
  const visiveis = area === 'todas' ? grupos : grupos.filter((g) => g.area === area)
  const perfil = usuario ? dados.perfis.find((p) => p.id === usuario.perfil_id) : undefined
  const qtdAjustes = ajustes ? Object.keys(ajustes).length : 0

  const cabecalho = (
    <div className="flex flex-col gap-3 tablet:flex-row tablet:items-end tablet:justify-between">
      <CampoSelecao rotulo="Usuário" className="tablet:w-72" value={usuario?.id ?? ''} onChange={(e) => aoEscolherUsuario(e.target.value)}>
        {dados.usuarios.map((u) => (
          <option key={u.id} value={u.id}>
            {u.nome}
            {u.ativo ? '' : ' (inativo)'}
          </option>
        ))}
      </CampoSelecao>
      {usuario && perfil && (
        <p className="text-celula text-secundario tablet:pb-2.5">
          Perfil {perfil.nome}
          {!usuario.principal && (
            <>
              {' · '}
              <span className="font-mono">{qtdAjustes}</span> {qtdAjustes === 1 ? 'ajuste próprio' : 'ajustes próprios'}
            </>
          )}
        </p>
      )}
    </div>
  )

  if (!usuario) return <div className="flex flex-col gap-4">{cabecalho}</div>

  const filtros = (
    <Filtros
      rotulo="Área das funções"
      ativo={area}
      aoMudar={setArea}
      opcoes={[{ id: 'todas', rotulo: 'Todas', contagem: dados.permissoes.length }, ...grupos.map((g) => ({ id: g.area, rotulo: g.titulo, contagem: g.itens.length }))]}
    />
  )

  const avisos = (
    <>
      {usuario.principal && <Aviso tom="info" titulo="Administrador principal: tudo liberado sempre" />}
      {!usuario.ativo && <Aviso tom="aviso" titulo="Usuário inativo">Enquanto estiver inativo, não entra no sistema nem usa nenhuma função</Aviso>}
    </>
  )

  if (!ajustes) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        {cabecalho}
        <div className="rounded-cartao border border-linha bg-cartao px-5 py-10 text-center text-celula text-apagado">Carregando as permissões de {usuario.nome}</div>
      </div>
    )
  }

  const valor = (chave: string) => usuario.principal || (ajustes[chave] ?? perfilTem(dados, usuario.perfil_id, chave))

  if (tamanho === 'celular') {
    return (
      <div className="flex flex-col gap-4">
        {cabecalho}
        {avisos}
        {filtros}
        <div className="flex flex-col rounded-cartao border border-linha bg-cartao px-4">
          {visiveis.map((g) => (
            <div key={g.area} className="flex flex-col">
              <span className="pb-1 pt-4 text-meta text-apagado">{g.titulo}</span>
              {g.itens.map((pm) => {
                const o = origem(ajustes[pm.chave], perfilTem(dados, usuario.perfil_id, pm.chave), usuario.principal)
                return (
                  <Chave
                    key={pm.chave}
                    className="w-full flex-row-reverse justify-between border-t border-linha py-2.5"
                    rotulo={pm.descricao}
                    sub={<span className={o.ajustado ? 'text-aviso' : undefined}>{o.texto}</span>}
                    ligada={valor(pm.chave)}
                    desativada={usuario.principal}
                    aoMudar={() => aoMarcar(pm.chave)}
                  />
                )
              })}
            </div>
          ))}
        </div>
      </div>
    )
  }

  const grade = 'minmax(0,1fr) 64px 96px 168px 112px'
  return (
    <div className="flex flex-col gap-4">
      {cabecalho}
      {avisos}
      {filtros}
      <div role="table" aria-label={`Permissões de ${usuario.nome}`} className="overflow-hidden rounded-cartao border border-linha bg-cartao">
        <div role="row" className="grid min-h-12 items-center gap-x-2 border-b border-linha px-5" style={{ gridTemplateColumns: grade }}>
          <div role="columnheader" className="text-meta text-apagado">Função</div>
          <div role="columnheader" className="text-center text-meta text-apagado">Perfil</div>
          <div role="columnheader" className="text-center text-meta text-tinta">{usuario.nome}</div>
          <div role="columnheader" className="text-meta text-apagado">De onde vem</div>
          <div role="columnheader" className="text-meta leading-4 text-apagado">Sem ela, pede senha do</div>
        </div>
        <div className="px-5">
          {visiveis.map((g) => (
            <div role="rowgroup" key={g.area} aria-label={g.titulo}>
              <div role="row" className="flex h-9 items-end pb-1.5">
                <span role="rowheader" className="text-meta text-apagado">{g.titulo}</span>
              </div>
              {g.itens.map((pm) => {
                const doPerfil = perfilTem(dados, usuario.perfil_id, pm.chave)
                const o = origem(ajustes[pm.chave], doPerfil, usuario.principal)
                return (
                  <div role="row" key={pm.chave} className="grid min-h-10 items-center gap-x-2 border-t border-linha" style={{ gridTemplateColumns: grade }}>
                    <div role="rowheader" className="py-2 text-celula text-tinta">{pm.descricao}</div>
                    <div role="cell" className="flex justify-center">
                      <Marcacao rotulo={<span className="sr-only">{`${pm.descricao} · perfil`}</span>} className="gap-0" checked={doPerfil || usuario.principal} disabled readOnly />
                    </div>
                    <div role="cell" className="flex justify-center">
                      <Marcacao
                        rotulo={<span className="sr-only">{`${pm.descricao} · ${usuario.nome}`}</span>}
                        className="gap-0"
                        checked={valor(pm.chave)}
                        disabled={usuario.principal}
                        onChange={() => aoMarcar(pm.chave)}
                      />
                    </div>
                    <div role="cell" className={cx('text-celula', o.ajustado ? 'text-aviso' : 'text-secundario')}>{o.texto}</div>
                    <div role="cell" className="text-celula text-secundario">{textoTipoSenha(pm.tipo_senha)}</div>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
        <p className="border-t border-linha px-5 py-3 text-meta text-apagado">
          Quem tem a função passa direto. Quem não tem pede a senha de quem tem, e a ação grava quem fez e quem autorizou
        </p>
      </div>
    </div>
  )
}
