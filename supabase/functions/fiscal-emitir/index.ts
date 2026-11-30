// Edge Function fiscal-emitir. Contrato: ../fiscal-comum/README.md
import { criarDeps, servir } from '../fiscal-comum/supabase.ts'
import { emitir } from './handler.ts'

servir((req, corpo) => emitir(criarDeps(req), corpo))
