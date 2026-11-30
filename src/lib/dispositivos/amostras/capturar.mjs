// Capturas da bobina HTML em 390, 1180 e 1440 (tests/capturas/DV-02/).
// Uso, na raiz do repositório: node src/lib/dispositivos/amostras/capturar.mjs [porta]
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'

const porta = Number(process.argv[2] ?? 5391)
const servidor = await createServer({ server: { port: porta, strictPort: true }, logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
try {
  mkdirSync('tests/capturas/DV-02', { recursive: true })
  for (const largura of [390, 1180, 1440]) {
    const pagina = await navegador.newPage({ viewport: { width: largura, height: largura === 390 ? 844 : 900 } })
    await pagina.goto(`http://localhost:${porta}/src/lib/dispositivos/amostras/index.html`)
    await pagina.waitForSelector('.bobina svg')
    const rolagemLateral = await pagina.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    if (rolagemLateral) throw new Error(`rolagem lateral em ${largura}`)
    await pagina.screenshot({ path: `tests/capturas/DV-02/${largura}.png`, fullPage: true })
    await pagina.close()
    console.log(`tests/capturas/DV-02/${largura}.png`)
  }
} finally {
  await navegador.close()
  await servidor.close()
}
