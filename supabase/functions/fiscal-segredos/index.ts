// Edge Function fiscal-segredos (H25). Contrato: ../fiscal-comum/README.md
import { criarDeps, servir } from '../fiscal-comum/supabase.ts'
import { segredos } from './handler.ts'

servir((req, corpo) => segredos(criarDeps(req), corpo))
