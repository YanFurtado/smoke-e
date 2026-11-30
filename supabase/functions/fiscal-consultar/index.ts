// Edge Function fiscal-consultar. Contrato: ../fiscal-comum/README.md
import { criarDeps, servir } from '../fiscal-comum/supabase.ts'
import { consultar } from './handler.ts'

servir((req, corpo) => consultar(criarDeps(req), corpo))
