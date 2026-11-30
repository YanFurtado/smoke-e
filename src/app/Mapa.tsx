import { Link } from 'react-router-dom'
import { listarTelas } from './roteador'
import type { App } from './tipos'

// Só em desenvolvimento: índice das telas já juntadas no integracao.
const NOMES: Record<App, string> = { caixa: 'Caixa (DAV / NFC-e)', host: 'HOST', loja: 'Loja' }

export default function Mapa() {
  const telas = listarTelas().sort((a, b) => a.codigo.localeCompare(b.codigo))
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24, maxWidth: 960, margin: '0 auto' }}>
      <h1 style={{ fontSize: 22, fontWeight: 700 }}>Smoke House · telas em montagem</h1>
      <p style={{ color: '#555', marginTop: 4 }}>Índice de desenvolvimento. Cada tela aparece aqui quando é juntada no branch integracao.</p>
      {(Object.keys(NOMES) as App[]).map((app) => {
        const doApp = telas.filter((t) => t.app === app)
        return (
          <section key={app} style={{ marginTop: 24 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700 }}>{NOMES[app]} · {doApp.length}</h2>
            {doApp.length === 0 ? (
              <p style={{ color: '#888' }}>Nenhuma tela ainda.</p>
            ) : (
              <ul style={{ marginTop: 8, lineHeight: 1.9 }}>
                {doApp.map((t) => (
                  <li key={t.codigo + t.caminho}>
                    {t.caminho.includes(':') ? (
                      <strong style={{ fontWeight: 500 }}>{t.codigo} · {t.titulo}</strong>
                    ) : (
                      <Link to={`/${app}/${t.caminho}`}>{t.codigo} · {t.titulo}</Link>
                    )}{' '}
                    <span style={{ color: '#888' }}>/{app}/{t.caminho}{t.permissao ? ` · ${t.permissao}` : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </main>
  )
}
