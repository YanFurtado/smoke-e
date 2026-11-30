// Edge Function fiscal-sincronizar-rtc (FS-07). Contrato: ../fiscal-comum/README.md
// pg_cron chama com o cabeçalho x-fiscal-cron = FISCAL_CRON_SEGREDO; o HOST chama com o JWT do usuário.
import { buscarCalculadora, criarDeps, servir } from '../fiscal-comum/supabase.ts'
import { segredoConfere } from '../fiscal-comum/http.ts'
import { sincronizar } from './handler.ts'

servir((req, corpo) => {
  const peloCron = segredoConfere(req.headers.get('x-fiscal-cron'), Deno.env.get('FISCAL_CRON_SEGREDO') ?? '')
  return sincronizar(criarDeps(req), corpo, buscarCalculadora, peloCron)
})
