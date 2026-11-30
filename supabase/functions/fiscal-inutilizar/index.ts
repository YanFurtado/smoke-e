// Edge Function fiscal-inutilizar. Contrato: ../fiscal-comum/README.md
import { criarDeps, servir } from '../fiscal-comum/supabase.ts'
import { inutilizar } from './handler.ts'

servir((req, corpo) => inutilizar(criarDeps(req), corpo))
