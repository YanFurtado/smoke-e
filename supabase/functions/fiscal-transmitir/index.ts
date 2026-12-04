// Edge Function fiscal-transmitir. Contrato: ../fiscal-comum/README.md
import { criarDeps, servir } from '../fiscal-comum/supabase.ts'
import { transmitirContingencia } from './handler.ts'

servir((req, corpo) => transmitirContingencia(criarDeps(req), corpo))
