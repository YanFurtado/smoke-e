// Edge Function fiscal-arquivo (N04). Contrato: ../fiscal-comum/README.md
import { criarDeps, servir } from '../fiscal-comum/supabase.ts'
import { arquivo } from './handler.ts'

servir((req, corpo) => arquivo(criarDeps(req), corpo))
