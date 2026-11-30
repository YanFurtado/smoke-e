// Edge Function fiscal-cancelar. Contrato: ../fiscal-comum/README.md
import { criarDeps, servir } from '../fiscal-comum/supabase.ts'
import { cancelar } from './handler.ts'

servir((req, corpo) => cancelar(criarDeps(req), corpo))
