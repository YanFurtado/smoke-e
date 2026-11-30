import type { ComponentType, LazyExoticComponent } from 'react'

export type App = 'caixa' | 'host' | 'loja'

/** O que cada tela exporta como `default` no seu `rota.tsx`. */
export interface RotaTela {
  /** Código da tela no 03-telas.md / FigCraft (ex.: 'D04', 'H06', 'E03'). */
  codigo: string
  app: App
  /** Caminho relativo ao app, sem barra inicial (ex.: 'venda', 'estoque/transferir'). '' = índice do app. */
  caminho: string
  titulo: string
  /** Chave de permissão exigida (contrato do pdv-banco). Sem valor = livre depois do login (ou público na loja). */
  permissao?: string
  /** true = a tela fica fora da moldura do app (sem menu, sem exigir login da moldura). Ex.: H01 Entrar, catálogos. */
  semMoldura?: boolean
  Componente: ComponentType | LazyExoticComponent<ComponentType>
}

/** O que cada moldura exporta como `default` em `src/apps/<app>/_moldura/moldura.tsx`. Deve renderizar <Outlet />. */
export type Moldura = ComponentType
