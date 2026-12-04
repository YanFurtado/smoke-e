// Gerado a partir do banco pelo pdv-banco (scripts/db/tipos.sh). Não editar à mão.
// Fonte: postgres-meta da VPS, esquema public.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      abatimentos: {
        Row: {
          criado_em: string
          devolucao_id: string | null
          id: string
          principal_antes: number
          titulo_id: string
          valor: number
        }
        Insert: {
          criado_em?: string
          devolucao_id?: string | null
          id?: string
          principal_antes: number
          titulo_id: string
          valor: number
        }
        Update: {
          criado_em?: string
          devolucao_id?: string | null
          id?: string
          principal_antes?: number
          titulo_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "abatimentos_devolucao_id_fkey"
            columns: ["devolucao_id"]
            referencedRelation: "devolucoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "abatimentos_titulo_id_fkey"
            columns: ["titulo_id"]
            referencedRelation: "titulos"
            referencedColumns: ["id"]
          },
        ]
      }
      acessos: {
        Row: {
          acao: string
          criado_em: string
          id: string
          tela: string | null
          usuario_id: string
        }
        Insert: {
          acao?: string
          criado_em?: string
          id?: string
          tela?: string | null
          usuario_id: string
        }
        Update: {
          acao?: string
          criado_em?: string
          id?: string
          tela?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "acessos_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      agenda_eventos: {
        Row: {
          criado_em: string
          criado_por: string | null
          data: string
          hora: string | null
          id: string
          loja_id: string | null
          responsavel: string | null
          tipo: string
          titulo: string
        }
        Insert: {
          criado_em?: string
          criado_por?: string | null
          data: string
          hora?: string | null
          id?: string
          loja_id?: string | null
          responsavel?: string | null
          tipo: string
          titulo: string
        }
        Update: {
          criado_em?: string
          criado_por?: string | null
          data?: string
          hora?: string | null
          id?: string
          loja_id?: string | null
          responsavel?: string | null
          tipo?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "agenda_eventos_criado_por_fkey"
            columns: ["criado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agenda_eventos_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      autorizacao_tokens: {
        Row: {
          acao: string
          autorizador_id: string
          criado_em: string
          expira_em: string
          id: string
          motivo: string | null
          solicitante_id: string
          usado_em: string | null
        }
        Insert: {
          acao: string
          autorizador_id: string
          criado_em?: string
          expira_em: string
          id?: string
          motivo?: string | null
          solicitante_id: string
          usado_em?: string | null
        }
        Update: {
          acao?: string
          autorizador_id?: string
          criado_em?: string
          expira_em?: string
          id?: string
          motivo?: string | null
          solicitante_id?: string
          usado_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "autorizacao_tokens_acao_fkey"
            columns: ["acao"]
            referencedRelation: "permissoes"
            referencedColumns: ["chave"]
          },
          {
            foreignKeyName: "autorizacao_tokens_autorizador_id_fkey"
            columns: ["autorizador_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autorizacao_tokens_solicitante_id_fkey"
            columns: ["solicitante_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      autorizacoes: {
        Row: {
          acao: string
          autorizador_id: string
          criado_em: string
          detalhes: Json | null
          direto: boolean
          id: string
          loja_id: string | null
          motivo: string | null
          registro_id: string | null
          registro_tabela: string | null
          token_id: string | null
          usuario_id: string
        }
        Insert: {
          acao: string
          autorizador_id: string
          criado_em?: string
          detalhes?: Json | null
          direto: boolean
          id?: string
          loja_id?: string | null
          motivo?: string | null
          registro_id?: string | null
          registro_tabela?: string | null
          token_id?: string | null
          usuario_id: string
        }
        Update: {
          acao?: string
          autorizador_id?: string
          criado_em?: string
          detalhes?: Json | null
          direto?: boolean
          id?: string
          loja_id?: string | null
          motivo?: string | null
          registro_id?: string | null
          registro_tabela?: string | null
          token_id?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "autorizacoes_acao_fkey"
            columns: ["acao"]
            referencedRelation: "permissoes"
            referencedColumns: ["chave"]
          },
          {
            foreignKeyName: "autorizacoes_autorizador_id_fkey"
            columns: ["autorizador_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autorizacoes_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autorizacoes_token_id_fkey"
            columns: ["token_id"]
            referencedRelation: "autorizacao_tokens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autorizacoes_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      backups: {
        Row: {
          arquivo_path: string | null
          criado_em: string
          criado_por: string | null
          erro: string | null
          id: string
          situacao: string
          tamanho: number | null
          tipo: string
        }
        Insert: {
          arquivo_path?: string | null
          criado_em?: string
          criado_por?: string | null
          erro?: string | null
          id?: string
          situacao?: string
          tamanho?: number | null
          tipo: string
        }
        Update: {
          arquivo_path?: string | null
          criado_em?: string
          criado_por?: string | null
          erro?: string | null
          id?: string
          situacao?: string
          tamanho?: number | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "backups_criado_por_fkey"
            columns: ["criado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      bairros_entrega: {
        Row: {
          ativo: boolean
          id: string
          loja_id: string
          nome: string
          provisorio: boolean
          taxa: number
        }
        Insert: {
          ativo?: boolean
          id?: string
          loja_id: string
          nome: string
          provisorio?: boolean
          taxa?: number
        }
        Update: {
          ativo?: boolean
          id?: string
          loja_id?: string
          nome?: string
          provisorio?: boolean
          taxa?: number
        }
        Relationships: [
          {
            foreignKeyName: "bairros_entrega_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      baixa_pagamentos: {
        Row: {
          baixa_id: string
          conta_id: string | null
          forma_id: string
          id: string
          valor: number
        }
        Insert: {
          baixa_id: string
          conta_id?: string | null
          forma_id: string
          id?: string
          valor: number
        }
        Update: {
          baixa_id?: string
          conta_id?: string | null
          forma_id?: string
          id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "baixa_pagamentos_baixa_id_fkey"
            columns: ["baixa_id"]
            referencedRelation: "baixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baixa_pagamentos_conta_fk"
            columns: ["conta_id"]
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baixa_pagamentos_forma_fk"
            columns: ["forma_id"]
            referencedRelation: "formas_pagamento"
            referencedColumns: ["id"]
          },
        ]
      }
      baixa_parcelas: {
        Row: {
          baixa_id: string
          desconto: number
          id: string
          juros_desde_antes: string
          juros_dispensado: number
          juros_pago: number
          juros_pendente_antes: number
          multa_cobrada_antes: boolean
          multa_dispensada: number
          multa_paga: number
          multa_pendente_antes: number
          principal_antes: number
          principal_depois: number
          principal_pago: number
          situacao_antes: string
          titulo_id: string
        }
        Insert: {
          baixa_id: string
          desconto?: number
          id?: string
          juros_desde_antes: string
          juros_dispensado?: number
          juros_pago?: number
          juros_pendente_antes: number
          multa_cobrada_antes: boolean
          multa_dispensada?: number
          multa_paga?: number
          multa_pendente_antes: number
          principal_antes: number
          principal_depois: number
          principal_pago?: number
          situacao_antes: string
          titulo_id: string
        }
        Update: {
          baixa_id?: string
          desconto?: number
          id?: string
          juros_desde_antes?: string
          juros_dispensado?: number
          juros_pago?: number
          juros_pendente_antes?: number
          multa_cobrada_antes?: boolean
          multa_dispensada?: number
          multa_paga?: number
          multa_pendente_antes?: number
          principal_antes?: number
          principal_depois?: number
          principal_pago?: number
          situacao_antes?: string
          titulo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "baixa_parcelas_baixa_id_fkey"
            columns: ["baixa_id"]
            referencedRelation: "baixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baixa_parcelas_titulo_id_fkey"
            columns: ["titulo_id"]
            referencedRelation: "titulos"
            referencedColumns: ["id"]
          },
        ]
      }
      baixas: {
        Row: {
          autorizador_id: string | null
          cliente_id: string | null
          criado_em: string
          desconto: number
          desfeita_em: string | null
          desfeita_por: string | null
          dispensou_multa_juros: boolean
          id: string
          juros: number
          loja_id: string
          motivo_desfazer: string | null
          multa: number
          recibo_id: string | null
          usuario_id: string
          uuid_local: string | null
          valor_pago: number
        }
        Insert: {
          autorizador_id?: string | null
          cliente_id?: string | null
          criado_em?: string
          desconto?: number
          desfeita_em?: string | null
          desfeita_por?: string | null
          dispensou_multa_juros?: boolean
          id?: string
          juros?: number
          loja_id: string
          motivo_desfazer?: string | null
          multa?: number
          recibo_id?: string | null
          usuario_id: string
          uuid_local?: string | null
          valor_pago: number
        }
        Update: {
          autorizador_id?: string | null
          cliente_id?: string | null
          criado_em?: string
          desconto?: number
          desfeita_em?: string | null
          desfeita_por?: string | null
          dispensou_multa_juros?: boolean
          id?: string
          juros?: number
          loja_id?: string
          motivo_desfazer?: string | null
          multa?: number
          recibo_id?: string | null
          usuario_id?: string
          uuid_local?: string | null
          valor_pago?: number
        }
        Relationships: [
          {
            foreignKeyName: "baixas_autorizador_id_fkey"
            columns: ["autorizador_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baixas_cliente_id_fkey"
            columns: ["cliente_id"]
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baixas_desfeita_por_fkey"
            columns: ["desfeita_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baixas_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baixas_recibo_id_fkey"
            columns: ["recibo_id"]
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "baixas_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      caixas: {
        Row: {
          aberto_em: string
          aberto_por: string | null
          fechado_automaticamente: boolean
          fechado_em: string | null
          fechado_por: string | null
          fechamento_cego: boolean
          fundo_troco: number
          id: string
          loja_id: string
          resumo: Json | null
          terminal_id: string
          usuario_id: string
          valores_informados: Json | null
        }
        Insert: {
          aberto_em?: string
          aberto_por?: string | null
          fechado_automaticamente?: boolean
          fechado_em?: string | null
          fechado_por?: string | null
          fechamento_cego?: boolean
          fundo_troco?: number
          id?: string
          loja_id: string
          resumo?: Json | null
          terminal_id: string
          usuario_id: string
          valores_informados?: Json | null
        }
        Update: {
          aberto_em?: string
          aberto_por?: string | null
          fechado_automaticamente?: boolean
          fechado_em?: string | null
          fechado_por?: string | null
          fechamento_cego?: boolean
          fundo_troco?: number
          id?: string
          loja_id?: string
          resumo?: Json | null
          terminal_id?: string
          usuario_id?: string
          valores_informados?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "caixas_aberto_por_fkey"
            columns: ["aberto_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caixas_fechado_por_fkey"
            columns: ["fechado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caixas_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caixas_terminal_id_fkey"
            columns: ["terminal_id"]
            referencedRelation: "terminais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caixas_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      cancelamentos: {
        Row: {
          autorizador_id: string | null
          caixa_id: string | null
          credito_devolvido: number
          criado_em: string
          dinheiro_devolvido: number
          estornos: Json
          id: string
          motivo: string
          observacao: string | null
          usuario_id: string
          venda_id: string
        }
        Insert: {
          autorizador_id?: string | null
          caixa_id?: string | null
          credito_devolvido?: number
          criado_em?: string
          dinheiro_devolvido?: number
          estornos?: Json
          id?: string
          motivo: string
          observacao?: string | null
          usuario_id: string
          venda_id: string
        }
        Update: {
          autorizador_id?: string | null
          caixa_id?: string | null
          credito_devolvido?: number
          criado_em?: string
          dinheiro_devolvido?: number
          estornos?: Json
          id?: string
          motivo?: string
          observacao?: string | null
          usuario_id?: string
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cancelamentos_autorizador_id_fkey"
            columns: ["autorizador_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cancelamentos_caixa_fk"
            columns: ["caixa_id"]
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cancelamentos_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cancelamentos_venda_id_fkey"
            columns: ["venda_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      categorias: {
        Row: {
          ativa: boolean
          cest_sugerido: string | null
          cfop_padrao: string | null
          criado_em: string
          csosn_padrao: string | null
          id: string
          ncm_sugerido: string | null
          nome: string
          ordem: number
          visivel_site: boolean
        }
        Insert: {
          ativa?: boolean
          cest_sugerido?: string | null
          cfop_padrao?: string | null
          criado_em?: string
          csosn_padrao?: string | null
          id?: string
          ncm_sugerido?: string | null
          nome: string
          ordem?: number
          visivel_site?: boolean
        }
        Update: {
          ativa?: boolean
          cest_sugerido?: string | null
          cfop_padrao?: string | null
          criado_em?: string
          csosn_padrao?: string | null
          id?: string
          ncm_sugerido?: string | null
          nome?: string
          ordem?: number
          visivel_site?: boolean
        }
        Relationships: []
      }
      chamado_eventos: {
        Row: {
          chamado_id: string
          criado_em: string
          id: string
          ordem: number
          texto: string | null
          tipo: string
          usuario_id: string
        }
        Insert: {
          chamado_id: string
          criado_em?: string
          id?: string
          ordem?: never
          texto?: string | null
          tipo: string
          usuario_id: string
        }
        Update: {
          chamado_id?: string
          criado_em?: string
          id?: string
          ordem?: never
          texto?: string | null
          tipo?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_eventos_chamado_id_fkey"
            columns: ["chamado_id"]
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_eventos_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      chamados: {
        Row: {
          aberto_por: string
          atualizado_em: string
          categoria: string
          concluido_em: string | null
          concluido_por: string | null
          criado_em: string
          descricao: string | null
          id: string
          loja_id: string | null
          para_perfil: string | null
          para_usuario: string | null
          resposta: string | null
          situacao: string
          titulo: string
        }
        Insert: {
          aberto_por: string
          atualizado_em?: string
          categoria: string
          concluido_em?: string | null
          concluido_por?: string | null
          criado_em?: string
          descricao?: string | null
          id?: string
          loja_id?: string | null
          para_perfil?: string | null
          para_usuario?: string | null
          resposta?: string | null
          situacao?: string
          titulo: string
        }
        Update: {
          aberto_por?: string
          atualizado_em?: string
          categoria?: string
          concluido_em?: string | null
          concluido_por?: string | null
          criado_em?: string
          descricao?: string | null
          id?: string
          loja_id?: string | null
          para_perfil?: string | null
          para_usuario?: string | null
          resposta?: string | null
          situacao?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamados_aberto_por_fkey"
            columns: ["aberto_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_concluido_por_fkey"
            columns: ["concluido_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_para_perfil_fkey"
            columns: ["para_perfil"]
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_para_usuario_fkey"
            columns: ["para_usuario"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      cliente_etiquetas: {
        Row: {
          calculada_em: string
          cliente_id: string
          etiqueta: string
        }
        Insert: {
          calculada_em?: string
          cliente_id: string
          etiqueta: string
        }
        Update: {
          calculada_em?: string
          cliente_id?: string
          etiqueta?: string
        }
        Relationships: [
          {
            foreignKeyName: "cliente_etiquetas_cliente_id_fkey"
            columns: ["cliente_id"]
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes: {
        Row: {
          aceita_ofertas: boolean
          atualizado_em: string
          bloqueado: boolean
          bloqueado_prazo: boolean
          busca: string
          cidade: string | null
          credito_saldo: number
          criado_em: string
          criado_por: string | null
          documento: string | null
          email: string | null
          id: string
          limite_prazo: number
          loja_cadastro_id: string | null
          nascimento: string | null
          nome: string
          observacao: string | null
          sempre_vip: boolean
          telefone: string | null
          uf: string | null
        }
        Insert: {
          aceita_ofertas?: boolean
          atualizado_em?: string
          bloqueado?: boolean
          bloqueado_prazo?: boolean
          busca?: string
          cidade?: string | null
          credito_saldo?: number
          criado_em?: string
          criado_por?: string | null
          documento?: string | null
          email?: string | null
          id?: string
          limite_prazo?: number
          loja_cadastro_id?: string | null
          nascimento?: string | null
          nome: string
          observacao?: string | null
          sempre_vip?: boolean
          telefone?: string | null
          uf?: string | null
        }
        Update: {
          aceita_ofertas?: boolean
          atualizado_em?: string
          bloqueado?: boolean
          bloqueado_prazo?: boolean
          busca?: string
          cidade?: string | null
          credito_saldo?: number
          criado_em?: string
          criado_por?: string | null
          documento?: string | null
          email?: string | null
          id?: string
          limite_prazo?: number
          loja_cadastro_id?: string | null
          nascimento?: string | null
          nome?: string
          observacao?: string | null
          sempre_vip?: boolean
          telefone?: string | null
          uf?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clientes_criado_por_fkey"
            columns: ["criado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clientes_loja_cadastro_id_fkey"
            columns: ["loja_cadastro_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes_excluidos: {
        Row: {
          descricao: string | null
          excluido_em: string
          excluido_por: string
          id: string
          motivo: string
        }
        Insert: {
          descricao?: string | null
          excluido_em?: string
          excluido_por: string
          id?: string
          motivo: string
        }
        Update: {
          descricao?: string | null
          excluido_em?: string
          excluido_por?: string
          id?: string
          motivo?: string
        }
        Relationships: [
          {
            foreignKeyName: "clientes_excluidos_excluido_por_fkey"
            columns: ["excluido_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      colaborador_sessoes: {
        Row: {
          colaborador_id: string
          criado_em: string
          encerrada_em: string | null
          expira_em: string
          id: string
        }
        Insert: {
          colaborador_id: string
          criado_em?: string
          encerrada_em?: string | null
          expira_em: string
          id?: string
        }
        Update: {
          colaborador_id?: string
          criado_em?: string
          encerrada_em?: string | null
          expira_em?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "colaborador_sessoes_colaborador_id_fkey"
            columns: ["colaborador_id"]
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      colaborador_tentativas: {
        Row: {
          colaborador_id: string
          criado_em: string
          id: string
          ok: boolean
        }
        Insert: {
          colaborador_id: string
          criado_em?: string
          id?: string
          ok: boolean
        }
        Update: {
          colaborador_id?: string
          criado_em?: string
          id?: string
          ok?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "colaborador_tentativas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      colaboradores: {
        Row: {
          ativo: boolean
          comissao_pct: number | null
          cor: string | null
          criado_em: string
          id: string
          loja_id: string
          meta_mensal: number
          nome: string
          pin_hash: string
          slug: string
          usuario_id: string | null
        }
        Insert: {
          ativo?: boolean
          comissao_pct?: number | null
          cor?: string | null
          criado_em?: string
          id?: string
          loja_id: string
          meta_mensal?: number
          nome: string
          pin_hash: string
          slug: string
          usuario_id?: string | null
        }
        Update: {
          ativo?: boolean
          comissao_pct?: number | null
          cor?: string | null
          criado_em?: string
          id?: string
          loja_id?: string
          meta_mensal?: number
          nome?: string
          pin_hash?: string
          slug?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "colaboradores_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "colaboradores_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      comissao_pagamentos: {
        Row: {
          colaborador_id: string
          id: string
          loja_id: string
          pago_em: string
          pago_por: string | null
          qtd: number
          total: number
          uuid_local: string | null
        }
        Insert: {
          colaborador_id: string
          id?: string
          loja_id: string
          pago_em?: string
          pago_por?: string | null
          qtd: number
          total: number
          uuid_local?: string | null
        }
        Update: {
          colaborador_id?: string
          id?: string
          loja_id?: string
          pago_em?: string
          pago_por?: string | null
          qtd?: number
          total?: number
          uuid_local?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comissao_pagamentos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comissao_pagamentos_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comissao_pagamentos_pago_por_fkey"
            columns: ["pago_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      comissoes: {
        Row: {
          base: number
          colaborador_id: string
          criado_em: string
          id: string
          pagamento_id: string | null
          pago_em: string | null
          pago_por: string | null
          pct: number
          pedido_id: string
          situacao: string
          valor: number
        }
        Insert: {
          base: number
          colaborador_id: string
          criado_em?: string
          id?: string
          pagamento_id?: string | null
          pago_em?: string | null
          pago_por?: string | null
          pct: number
          pedido_id: string
          situacao?: string
          valor: number
        }
        Update: {
          base?: number
          colaborador_id?: string
          criado_em?: string
          id?: string
          pagamento_id?: string | null
          pago_em?: string | null
          pago_por?: string | null
          pct?: number
          pedido_id?: string
          situacao?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "comissoes_colaborador_id_fkey"
            columns: ["colaborador_id"]
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comissoes_pagamento_id_fkey"
            columns: ["pagamento_id"]
            referencedRelation: "comissao_pagamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comissoes_pago_por_fkey"
            columns: ["pago_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comissoes_pedido_id_fkey"
            columns: ["pedido_id"]
            referencedRelation: "pedidos_site"
            referencedColumns: ["id"]
          },
        ]
      }
      config_geral: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          etiqueta_aniversario_dias: number
          etiqueta_inativo_dias: number
          etiqueta_recorrente_semanas: number
          etiqueta_sumido_dias: number
          etiqueta_vip_dias: number
          etiqueta_vip_valor: number
          id: boolean
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          etiqueta_aniversario_dias?: number
          etiqueta_inativo_dias?: number
          etiqueta_recorrente_semanas?: number
          etiqueta_sumido_dias?: number
          etiqueta_vip_dias?: number
          etiqueta_vip_valor?: number
          id?: boolean
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          etiqueta_aniversario_dias?: number
          etiqueta_inativo_dias?: number
          etiqueta_recorrente_semanas?: number
          etiqueta_sumido_dias?: number
          etiqueta_vip_dias?: number
          etiqueta_vip_valor?: number
          id?: boolean
        }
        Relationships: []
      }
      configuracoes: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          cancelar_cupom_pede_senha: boolean
          cancelar_item_pede_senha: boolean
          desconto_max_sem_senha: number
          devolucao_forma_reembolso: string
          devolucao_pede_senha: boolean
          fechamento_cego: boolean
          fundo_troco_sugerido: number
          gaveta: string | null
          importar_dav_ao_finalizar: boolean
          impressora_cupom: string | null
          impressora_danfe: string | null
          juros_mes_pct: number
          loja_id: string
          multa_pct: number
          pesquisa_parte_nome: boolean
          prazo_max_parcelas: number
          prazo_vencimento_dias: number
          preco_atacado_ativo: boolean
          sobra_troca_vira_credito: boolean
          troca_exige_ticket: boolean
          troca_pede_senha: boolean
          troca_prazo_dias: number
          troca_volta_estoque: boolean
          venda_prazo_ligada: boolean
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          cancelar_cupom_pede_senha?: boolean
          cancelar_item_pede_senha?: boolean
          desconto_max_sem_senha?: number
          devolucao_forma_reembolso?: string
          devolucao_pede_senha?: boolean
          fechamento_cego?: boolean
          fundo_troco_sugerido?: number
          gaveta?: string | null
          importar_dav_ao_finalizar?: boolean
          impressora_cupom?: string | null
          impressora_danfe?: string | null
          juros_mes_pct?: number
          loja_id: string
          multa_pct?: number
          pesquisa_parte_nome?: boolean
          prazo_max_parcelas?: number
          prazo_vencimento_dias?: number
          preco_atacado_ativo?: boolean
          sobra_troca_vira_credito?: boolean
          troca_exige_ticket?: boolean
          troca_pede_senha?: boolean
          troca_prazo_dias?: number
          troca_volta_estoque?: boolean
          venda_prazo_ligada?: boolean
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          cancelar_cupom_pede_senha?: boolean
          cancelar_item_pede_senha?: boolean
          desconto_max_sem_senha?: number
          devolucao_forma_reembolso?: string
          devolucao_pede_senha?: boolean
          fechamento_cego?: boolean
          fundo_troco_sugerido?: number
          gaveta?: string | null
          importar_dav_ao_finalizar?: boolean
          impressora_cupom?: string | null
          impressora_danfe?: string | null
          juros_mes_pct?: number
          loja_id?: string
          multa_pct?: number
          pesquisa_parte_nome?: boolean
          prazo_max_parcelas?: number
          prazo_vencimento_dias?: number
          preco_atacado_ativo?: boolean
          sobra_troca_vira_credito?: boolean
          troca_exige_ticket?: boolean
          troca_pede_senha?: boolean
          troca_prazo_dias?: number
          troca_volta_estoque?: boolean
          venda_prazo_ligada?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "configuracoes_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      contas: {
        Row: {
          ativa: boolean
          criado_em: string
          id: string
          loja_id: string
          nome: string
          tipo: string
        }
        Insert: {
          ativa?: boolean
          criado_em?: string
          id?: string
          loja_id: string
          nome: string
          tipo: string
        }
        Update: {
          ativa?: boolean
          criado_em?: string
          id?: string
          loja_id?: string
          nome?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "contas_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      contas_pagar: {
        Row: {
          cancelado_em: string | null
          categoria: string
          criado_em: string
          criado_por: string | null
          descricao: string
          documento: string | null
          fornecedor_id: string | null
          id: string
          loja_id: string
          nota_compra_id: string | null
          origem: string
          pago_conta_id: string | null
          pago_em: string | null
          pago_valor: number
          situacao: string
          uuid_local: string | null
          valor: number
          vencimento: string
        }
        Insert: {
          cancelado_em?: string | null
          categoria?: string
          criado_em?: string
          criado_por?: string | null
          descricao: string
          documento?: string | null
          fornecedor_id?: string | null
          id?: string
          loja_id: string
          nota_compra_id?: string | null
          origem?: string
          pago_conta_id?: string | null
          pago_em?: string | null
          pago_valor?: number
          situacao?: string
          uuid_local?: string | null
          valor: number
          vencimento: string
        }
        Update: {
          cancelado_em?: string | null
          categoria?: string
          criado_em?: string
          criado_por?: string | null
          descricao?: string
          documento?: string | null
          fornecedor_id?: string | null
          id?: string
          loja_id?: string
          nota_compra_id?: string | null
          origem?: string
          pago_conta_id?: string | null
          pago_em?: string | null
          pago_valor?: number
          situacao?: string
          uuid_local?: string | null
          valor?: number
          vencimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "contas_pagar_criado_por_fkey"
            columns: ["criado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_pagar_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_pagar_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_pagar_nota_compra_id_fkey"
            columns: ["nota_compra_id"]
            referencedRelation: "notas_compra"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_pagar_pago_conta_id_fkey"
            columns: ["pago_conta_id"]
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
        ]
      }
      credito_movimentos: {
        Row: {
          autorizador_id: string | null
          caixa_id: string | null
          cliente_id: string
          criado_em: string
          documento: string | null
          forma_id: string | null
          id: string
          motivo: string | null
          origem: string
          saldo_depois: number
          usuario_id: string | null
          valor: number
          venda_id: string | null
        }
        Insert: {
          autorizador_id?: string | null
          caixa_id?: string | null
          cliente_id: string
          criado_em?: string
          documento?: string | null
          forma_id?: string | null
          id?: string
          motivo?: string | null
          origem: string
          saldo_depois: number
          usuario_id?: string | null
          valor: number
          venda_id?: string | null
        }
        Update: {
          autorizador_id?: string | null
          caixa_id?: string | null
          cliente_id?: string
          criado_em?: string
          documento?: string | null
          forma_id?: string | null
          id?: string
          motivo?: string | null
          origem?: string
          saldo_depois?: number
          usuario_id?: string | null
          valor?: number
          venda_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "credito_movimentos_autorizador_id_fkey"
            columns: ["autorizador_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credito_movimentos_caixa_id_fkey"
            columns: ["caixa_id"]
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credito_movimentos_cliente_id_fkey"
            columns: ["cliente_id"]
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credito_movimentos_forma_fk"
            columns: ["forma_id"]
            referencedRelation: "formas_pagamento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credito_movimentos_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credito_movimentos_venda_id_fkey"
            columns: ["venda_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      devolucao_itens: {
        Row: {
          devolucao_id: string
          id: string
          produto_id: string
          quantidade: number
          valor_unitario: number
          venda_item_id: string
          volta_estoque: boolean
        }
        Insert: {
          devolucao_id: string
          id?: string
          produto_id: string
          quantidade: number
          valor_unitario: number
          venda_item_id: string
          volta_estoque?: boolean
        }
        Update: {
          devolucao_id?: string
          id?: string
          produto_id?: string
          quantidade?: number
          valor_unitario?: number
          venda_item_id?: string
          volta_estoque?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "devolucao_itens_devolucao_id_fkey"
            columns: ["devolucao_id"]
            referencedRelation: "devolucoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucao_itens_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucao_itens_venda_item_id_fkey"
            columns: ["venda_item_id"]
            referencedRelation: "venda_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      devolucoes: {
        Row: {
          abatido_prazo: number
          autorizador_id: string | null
          caixa_id: string | null
          cliente_id: string | null
          criado_em: string
          forma_id: string | null
          forma_reembolso: string
          id: string
          loja_id: string
          numero: number
          reembolsado: number
          usuario_id: string
          uuid_local: string | null
          valor_total: number
          venda_id: string
        }
        Insert: {
          abatido_prazo?: number
          autorizador_id?: string | null
          caixa_id?: string | null
          cliente_id?: string | null
          criado_em?: string
          forma_id?: string | null
          forma_reembolso: string
          id?: string
          loja_id: string
          numero: number
          reembolsado?: number
          usuario_id: string
          uuid_local?: string | null
          valor_total: number
          venda_id: string
        }
        Update: {
          abatido_prazo?: number
          autorizador_id?: string | null
          caixa_id?: string | null
          cliente_id?: string | null
          criado_em?: string
          forma_id?: string | null
          forma_reembolso?: string
          id?: string
          loja_id?: string
          numero?: number
          reembolsado?: number
          usuario_id?: string
          uuid_local?: string | null
          valor_total?: number
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "devolucoes_autorizador_id_fkey"
            columns: ["autorizador_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucoes_caixa_fk"
            columns: ["caixa_id"]
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucoes_cliente_fk"
            columns: ["cliente_id"]
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucoes_forma_fk"
            columns: ["forma_id"]
            referencedRelation: "formas_pagamento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucoes_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucoes_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucoes_venda_id_fkey"
            columns: ["venda_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      divergencias: {
        Row: {
          caixa_id: string
          criado_em: string
          desfeita_em: string | null
          desfeita_por: string | null
          diferenca: number | null
          forma_id: string
          id: string
          motivo: string
          motivo_desfazer: string | null
          observacao: string | null
          usuario_id: string
          valor_contado: number
          valor_sistema: number
        }
        Insert: {
          caixa_id: string
          criado_em?: string
          desfeita_em?: string | null
          desfeita_por?: string | null
          diferenca?: number | null
          forma_id: string
          id?: string
          motivo: string
          motivo_desfazer?: string | null
          observacao?: string | null
          usuario_id: string
          valor_contado: number
          valor_sistema: number
        }
        Update: {
          caixa_id?: string
          criado_em?: string
          desfeita_em?: string | null
          desfeita_por?: string | null
          diferenca?: number | null
          forma_id?: string
          id?: string
          motivo?: string
          motivo_desfazer?: string | null
          observacao?: string | null
          usuario_id?: string
          valor_contado?: number
          valor_sistema?: number
        }
        Relationships: [
          {
            foreignKeyName: "divergencias_caixa_id_fkey"
            columns: ["caixa_id"]
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "divergencias_desfeita_por_fkey"
            columns: ["desfeita_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "divergencias_forma_fk"
            columns: ["forma_id"]
            referencedRelation: "formas_pagamento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "divergencias_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_faltas_offline: {
        Row: {
          criado_em: string
          id: string
          loja_id: string
          produto_id: string
          quantidade_faltante: number
          quantidade_vendida: number
          resolvida_em: string | null
          resolvida_por: string | null
          venda_id: string
        }
        Insert: {
          criado_em?: string
          id?: string
          loja_id: string
          produto_id: string
          quantidade_faltante: number
          quantidade_vendida: number
          resolvida_em?: string | null
          resolvida_por?: string | null
          venda_id: string
        }
        Update: {
          criado_em?: string
          id?: string
          loja_id?: string
          produto_id?: string
          quantidade_faltante?: number
          quantidade_vendida?: number
          resolvida_em?: string | null
          resolvida_por?: string | null
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "estoque_faltas_offline_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_faltas_offline_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_faltas_offline_resolvida_por_fkey"
            columns: ["resolvida_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_faltas_offline_venda_id_fkey"
            columns: ["venda_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_movimentos: {
        Row: {
          caixa_id: string | null
          criado_em: string
          custo_unitario: number | null
          documento: string | null
          id: string
          local: string
          loja_id: string
          motivo: string | null
          observacao: string | null
          origem_id: string | null
          origem_tabela: string | null
          produto_id: string
          quantidade: number
          saldo_antes: number
          saldo_depois: number
          seq: number
          tipo: string
          usuario_id: string | null
          uuid_local: string | null
        }
        Insert: {
          caixa_id?: string | null
          criado_em?: string
          custo_unitario?: number | null
          documento?: string | null
          id?: string
          local: string
          loja_id: string
          motivo?: string | null
          observacao?: string | null
          origem_id?: string | null
          origem_tabela?: string | null
          produto_id: string
          quantidade: number
          saldo_antes: number
          saldo_depois: number
          seq?: never
          tipo: string
          usuario_id?: string | null
          uuid_local?: string | null
        }
        Update: {
          caixa_id?: string | null
          criado_em?: string
          custo_unitario?: number | null
          documento?: string | null
          id?: string
          local?: string
          loja_id?: string
          motivo?: string | null
          observacao?: string | null
          origem_id?: string | null
          origem_tabela?: string | null
          produto_id?: string
          quantidade?: number
          saldo_antes?: number
          saldo_depois?: number
          seq?: never
          tipo?: string
          usuario_id?: string | null
          uuid_local?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "estoque_movimentos_caixa_fk"
            columns: ["caixa_id"]
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_movimentos_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_movimentos_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_movimentos_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_saldos: {
        Row: {
          local: string
          loja_id: string
          minimo: number
          produto_id: string
          quantidade: number
        }
        Insert: {
          local: string
          loja_id: string
          minimo?: number
          produto_id: string
          quantidade?: number
        }
        Update: {
          local?: string
          loja_id?: string
          minimo?: number
          produto_id?: string
          quantidade?: number
        }
        Relationships: [
          {
            foreignKeyName: "estoque_saldos_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_saldos_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      eventos_fiscais: {
        Row: {
          autorizador_id: string | null
          criado_em: string
          cstat: string | null
          id: string
          justificativa: string | null
          loja_id: string
          nfce_id: string | null
          protocolo: string | null
          situacao: string
          tipo: string
          usuario_id: string | null
          xml_path: string | null
          xmotivo: string | null
        }
        Insert: {
          autorizador_id?: string | null
          criado_em?: string
          cstat?: string | null
          id?: string
          justificativa?: string | null
          loja_id: string
          nfce_id?: string | null
          protocolo?: string | null
          situacao?: string
          tipo: string
          usuario_id?: string | null
          xml_path?: string | null
          xmotivo?: string | null
        }
        Update: {
          autorizador_id?: string | null
          criado_em?: string
          cstat?: string | null
          id?: string
          justificativa?: string | null
          loja_id?: string
          nfce_id?: string | null
          protocolo?: string | null
          situacao?: string
          tipo?: string
          usuario_id?: string | null
          xml_path?: string | null
          xmotivo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "eventos_fiscais_autorizador_id_fkey"
            columns: ["autorizador_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eventos_fiscais_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eventos_fiscais_nfce_id_fkey"
            columns: ["nfce_id"]
            referencedRelation: "nfce"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eventos_fiscais_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_aliquotas_sn: {
        Row: {
          competencia: string
          fonte: string
          informado_em: string
          informado_por: string | null
          loja_id: string
          p_cbs_sn: number
          p_ibs_sn: number
        }
        Insert: {
          competencia: string
          fonte?: string
          informado_em?: string
          informado_por?: string | null
          loja_id: string
          p_cbs_sn: number
          p_ibs_sn: number
        }
        Update: {
          competencia?: string
          fonte?: string
          informado_em?: string
          informado_por?: string | null
          loja_id?: string
          p_cbs_sn?: number
          p_ibs_sn?: number
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_aliquotas_sn_informado_por_fkey"
            columns: ["informado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_aliquotas_sn_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_config: {
        Row: {
          ambiente: number
          atualizado_em: string
          atualizado_por: string | null
          cancelamento_prazo_base: string
          cancelamento_prazo_min: number
          cativsn: string
          certificado_titular: string | null
          certificado_validade: string | null
          crt: number
          csc_id: string | null
          exigir_st_retido: boolean
          ibscbs_informar_desde: string
          ibscbs_opcao: string
          ibscbs_teste_homologacao: boolean
          loja_id: string
          producao_liberada_em: string | null
          producao_liberada_por: string | null
          rtc_versao: string | null
          simples_com_gibscbs: boolean
          transmissao_expira_seg: number
        }
        Insert: {
          ambiente?: number
          atualizado_em?: string
          atualizado_por?: string | null
          cancelamento_prazo_base?: string
          cancelamento_prazo_min?: number
          cativsn?: string
          certificado_titular?: string | null
          certificado_validade?: string | null
          crt?: number
          csc_id?: string | null
          exigir_st_retido?: boolean
          ibscbs_informar_desde?: string
          ibscbs_opcao?: string
          ibscbs_teste_homologacao?: boolean
          loja_id: string
          producao_liberada_em?: string | null
          producao_liberada_por?: string | null
          rtc_versao?: string | null
          simples_com_gibscbs?: boolean
          transmissao_expira_seg?: number
        }
        Update: {
          ambiente?: number
          atualizado_em?: string
          atualizado_por?: string | null
          cancelamento_prazo_base?: string
          cancelamento_prazo_min?: number
          cativsn?: string
          certificado_titular?: string | null
          certificado_validade?: string | null
          crt?: number
          csc_id?: string | null
          exigir_st_retido?: boolean
          ibscbs_informar_desde?: string
          ibscbs_opcao?: string
          ibscbs_teste_homologacao?: boolean
          loja_id?: string
          producao_liberada_em?: string | null
          producao_liberada_por?: string | null
          rtc_versao?: string | null
          simples_com_gibscbs?: boolean
          transmissao_expira_seg?: number
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_config_atualizado_por_fkey"
            columns: ["atualizado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_config_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_config_producao_liberada_por_fkey"
            columns: ["producao_liberada_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_segredos: {
        Row: {
          atualizado_em: string
          certificado_path: string | null
          certificado_senha: string | null
          csc: string | null
          csc_id: string | null
          loja_id: string
        }
        Insert: {
          atualizado_em?: string
          certificado_path?: string | null
          certificado_senha?: string | null
          csc?: string | null
          csc_id?: string | null
          loja_id: string
        }
        Update: {
          atualizado_em?: string
          certificado_path?: string | null
          certificado_senha?: string | null
          csc?: string | null
          csc_id?: string | null
          loja_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_segredos_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      formas_pagamento: {
        Row: {
          aceita_troco: boolean
          ativa: boolean
          conta_id: string | null
          criado_em: string
          fixa: boolean
          id: string
          loja_id: string
          maquininha: string | null
          max_parcelas: number
          nome: string
          ordem: number
          permite_parcelar: boolean
          recebe_em_dias: number
          taxa_pct: number
          tipo: string
        }
        Insert: {
          aceita_troco?: boolean
          ativa?: boolean
          conta_id?: string | null
          criado_em?: string
          fixa?: boolean
          id?: string
          loja_id: string
          maquininha?: string | null
          max_parcelas?: number
          nome: string
          ordem?: number
          permite_parcelar?: boolean
          recebe_em_dias?: number
          taxa_pct?: number
          tipo: string
        }
        Update: {
          aceita_troco?: boolean
          ativa?: boolean
          conta_id?: string | null
          criado_em?: string
          fixa?: boolean
          id?: string
          loja_id?: string
          maquininha?: string | null
          max_parcelas?: number
          nome?: string
          ordem?: number
          permite_parcelar?: boolean
          recebe_em_dias?: number
          taxa_pct?: number
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "formas_pagamento_conta_id_fkey"
            columns: ["conta_id"]
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "formas_pagamento_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedores: {
        Row: {
          cidade: string | null
          cnpj: string | null
          contato: string | null
          criado_em: string
          criado_por: string | null
          email: string | null
          excluido_em: string | null
          excluido_por: string | null
          id: string
          razao_social: string
          telefone: string | null
          uf: string | null
        }
        Insert: {
          cidade?: string | null
          cnpj?: string | null
          contato?: string | null
          criado_em?: string
          criado_por?: string | null
          email?: string | null
          excluido_em?: string | null
          excluido_por?: string | null
          id?: string
          razao_social: string
          telefone?: string | null
          uf?: string | null
        }
        Update: {
          cidade?: string | null
          cnpj?: string | null
          contato?: string | null
          criado_em?: string
          criado_por?: string | null
          email?: string | null
          excluido_em?: string | null
          excluido_por?: string | null
          id?: string
          razao_social?: string
          telefone?: string | null
          uf?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fornecedores_criado_por_fkey"
            columns: ["criado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedores_excluido_por_fkey"
            columns: ["excluido_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      historico_custo: {
        Row: {
          criado_em: string
          custo_anterior: number | null
          custo_novo: number
          documento: string | null
          id: string
          origem: string
          produto_id: string
          usuario_id: string | null
        }
        Insert: {
          criado_em?: string
          custo_anterior?: number | null
          custo_novo: number
          documento?: string | null
          id?: string
          origem: string
          produto_id: string
          usuario_id?: string | null
        }
        Update: {
          criado_em?: string
          custo_anterior?: number | null
          custo_novo?: number
          documento?: string | null
          id?: string
          origem?: string
          produto_id?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "historico_custo_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_custo_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      historico_preco: {
        Row: {
          criado_em: string
          de: number | null
          id: string
          para: number
          produto_id: string
          usuario_id: string | null
        }
        Insert: {
          criado_em?: string
          de?: number | null
          id?: string
          para: number
          produto_id: string
          usuario_id?: string | null
        }
        Update: {
          criado_em?: string
          de?: number | null
          id?: string
          para?: number
          produto_id?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "historico_preco_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_preco_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      integracoes: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          configuracao: Json
          id: string
          loja_id: string
          situacao: string
          tipo: string
        }
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          configuracao?: Json
          id?: string
          loja_id: string
          situacao?: string
          tipo: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          configuracao?: Json
          id?: string
          loja_id?: string
          situacao?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "integracoes_atualizado_por_fkey"
            columns: ["atualizado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integracoes_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      inutilizacoes: {
        Row: {
          autorizador_id: string | null
          criado_em: string
          cstat: string | null
          id: string
          justificativa: string
          loja_id: string
          numero_final: number
          numero_inicial: number
          protocolo: string | null
          serie: number
          situacao: string
          usuario_id: string | null
          xml_path: string | null
          xmotivo: string | null
        }
        Insert: {
          autorizador_id?: string | null
          criado_em?: string
          cstat?: string | null
          id?: string
          justificativa: string
          loja_id: string
          numero_final: number
          numero_inicial: number
          protocolo?: string | null
          serie: number
          situacao?: string
          usuario_id?: string | null
          xml_path?: string | null
          xmotivo?: string | null
        }
        Update: {
          autorizador_id?: string | null
          criado_em?: string
          cstat?: string | null
          id?: string
          justificativa?: string
          loja_id?: string
          numero_final?: number
          numero_inicial?: number
          protocolo?: string | null
          serie?: number
          situacao?: string
          usuario_id?: string | null
          xml_path?: string | null
          xmotivo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inutilizacoes_autorizador_id_fkey"
            columns: ["autorizador_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inutilizacoes_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inutilizacoes_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      lancamentos: {
        Row: {
          caixa_id: string | null
          categoria: string
          conta_id: string | null
          criado_em: string
          data: string
          descricao: string | null
          forma_id: string | null
          id: string
          loja_id: string
          origem_id: string | null
          origem_tabela: string | null
          tipo: string
          usuario_id: string | null
          uuid_local: string | null
          valor: number
        }
        Insert: {
          caixa_id?: string | null
          categoria: string
          conta_id?: string | null
          criado_em?: string
          data: string
          descricao?: string | null
          forma_id?: string | null
          id?: string
          loja_id: string
          origem_id?: string | null
          origem_tabela?: string | null
          tipo: string
          usuario_id?: string | null
          uuid_local?: string | null
          valor: number
        }
        Update: {
          caixa_id?: string | null
          categoria?: string
          conta_id?: string | null
          criado_em?: string
          data?: string
          descricao?: string | null
          forma_id?: string | null
          id?: string
          loja_id?: string
          origem_id?: string | null
          origem_tabela?: string | null
          tipo?: string
          usuario_id?: string | null
          uuid_local?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "lancamentos_caixa_id_fkey"
            columns: ["caixa_id"]
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_conta_id_fkey"
            columns: ["conta_id"]
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_forma_id_fkey"
            columns: ["forma_id"]
            referencedRelation: "formas_pagamento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lancamentos_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      loja_config: {
        Row: {
          atualizado_em: string
          comissao_pct: number
          desconto_pix_pct: number
          eta: string | null
          horarios: Json
          loja_id: string
          margem_estimada_pct: number
          promo_3por2: boolean
          provisorio: boolean
        }
        Insert: {
          atualizado_em?: string
          comissao_pct?: number
          desconto_pix_pct?: number
          eta?: string | null
          horarios?: Json
          loja_id: string
          margem_estimada_pct?: number
          promo_3por2?: boolean
          provisorio?: boolean
        }
        Update: {
          atualizado_em?: string
          comissao_pct?: number
          desconto_pix_pct?: number
          eta?: string | null
          horarios?: Json
          loja_id?: string
          margem_estimada_pct?: number
          promo_3por2?: boolean
          provisorio?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "loja_config_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      lojas: {
        Row: {
          ativa: boolean
          atualizado_em: string
          bairro: string | null
          cep: string | null
          cidade: string
          cnpj: string | null
          codigo: string
          codigo_ibge: string
          criado_em: string
          descricao_curta: string | null
          endereco: string | null
          google_avaliacoes: number | null
          google_nota: number | null
          id: string
          ie: string | null
          mapa_url: string | null
          nome: string
          nome_fantasia: string
          numero: string | null
          provisorio: boolean
          razao_social: string | null
          regime: string
          tabela_ibpt: string | null
          telefone: string | null
          uf: string
          whatsapp: string | null
        }
        Insert: {
          ativa?: boolean
          atualizado_em?: string
          bairro?: string | null
          cep?: string | null
          cidade: string
          cnpj?: string | null
          codigo: string
          codigo_ibge: string
          criado_em?: string
          descricao_curta?: string | null
          endereco?: string | null
          google_avaliacoes?: number | null
          google_nota?: number | null
          id?: string
          ie?: string | null
          mapa_url?: string | null
          nome: string
          nome_fantasia: string
          numero?: string | null
          provisorio?: boolean
          razao_social?: string | null
          regime?: string
          tabela_ibpt?: string | null
          telefone?: string | null
          uf: string
          whatsapp?: string | null
        }
        Update: {
          ativa?: boolean
          atualizado_em?: string
          bairro?: string | null
          cep?: string | null
          cidade?: string
          cnpj?: string | null
          codigo?: string
          codigo_ibge?: string
          criado_em?: string
          descricao_curta?: string | null
          endereco?: string | null
          google_avaliacoes?: number | null
          google_nota?: number | null
          id?: string
          ie?: string | null
          mapa_url?: string | null
          nome?: string
          nome_fantasia?: string
          numero?: string | null
          provisorio?: boolean
          razao_social?: string | null
          regime?: string
          tabela_ibpt?: string | null
          telefone?: string | null
          uf?: string
          whatsapp?: string | null
        }
        Relationships: []
      }
      marcas: {
        Row: {
          criado_em: string
          id: string
          nome: string
        }
        Insert: {
          criado_em?: string
          id?: string
          nome: string
        }
        Update: {
          criado_em?: string
          id?: string
          nome?: string
        }
        Relationships: []
      }
      movimentos_caixa: {
        Row: {
          autorizador_id: string | null
          caixa_id: string
          cliente_id: string | null
          conta_pagar_id: string | null
          criado_em: string
          destino: string | null
          forma_id: string | null
          id: string
          justificativa: string | null
          loja_id: string
          tipo: string
          usuario_id: string
          uuid_local: string | null
          valor: number
        }
        Insert: {
          autorizador_id?: string | null
          caixa_id: string
          cliente_id?: string | null
          conta_pagar_id?: string | null
          criado_em?: string
          destino?: string | null
          forma_id?: string | null
          id?: string
          justificativa?: string | null
          loja_id: string
          tipo: string
          usuario_id: string
          uuid_local?: string | null
          valor: number
        }
        Update: {
          autorizador_id?: string | null
          caixa_id?: string
          cliente_id?: string | null
          conta_pagar_id?: string | null
          criado_em?: string
          destino?: string | null
          forma_id?: string | null
          id?: string
          justificativa?: string | null
          loja_id?: string
          tipo?: string
          usuario_id?: string
          uuid_local?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "movimentos_caixa_autorizador_id_fkey"
            columns: ["autorizador_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_caixa_caixa_id_fkey"
            columns: ["caixa_id"]
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_caixa_cliente_fk"
            columns: ["cliente_id"]
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_caixa_conta_pagar_fk"
            columns: ["conta_pagar_id"]
            referencedRelation: "contas_pagar"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_caixa_forma_fk"
            columns: ["forma_id"]
            referencedRelation: "formas_pagamento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_caixa_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimentos_caixa_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      nfce: {
        Row: {
          ambiente: number
          atualizado_em: string
          chave: string | null
          criado_em: string
          cstat: string | null
          danfe_path: string | null
          dh_cont: string | null
          dh_emi: string | null
          dh_recbto: string | null
          ibscbs_modo: string | null
          id: string
          loja_id: string
          motivo_contingencia: string | null
          numero: number
          protocolo: string | null
          rtc_versao: string | null
          serie: number
          situacao: string
          tentativas: number
          terminal_id: string | null
          tp_emis: number
          transmitindo_desde: string | null
          tributos_aprox: number | null
          valor_total: number
          venda_id: string
          xml_path: string | null
          xmotivo: string | null
        }
        Insert: {
          ambiente?: number
          atualizado_em?: string
          chave?: string | null
          criado_em?: string
          cstat?: string | null
          danfe_path?: string | null
          dh_cont?: string | null
          dh_emi?: string | null
          dh_recbto?: string | null
          ibscbs_modo?: string | null
          id?: string
          loja_id: string
          motivo_contingencia?: string | null
          numero: number
          protocolo?: string | null
          rtc_versao?: string | null
          serie: number
          situacao?: string
          tentativas?: number
          terminal_id?: string | null
          tp_emis?: number
          transmitindo_desde?: string | null
          tributos_aprox?: number | null
          valor_total: number
          venda_id: string
          xml_path?: string | null
          xmotivo?: string | null
        }
        Update: {
          ambiente?: number
          atualizado_em?: string
          chave?: string | null
          criado_em?: string
          cstat?: string | null
          danfe_path?: string | null
          dh_cont?: string | null
          dh_emi?: string | null
          dh_recbto?: string | null
          ibscbs_modo?: string | null
          id?: string
          loja_id?: string
          motivo_contingencia?: string | null
          numero?: number
          protocolo?: string | null
          rtc_versao?: string | null
          serie?: number
          situacao?: string
          tentativas?: number
          terminal_id?: string | null
          tp_emis?: number
          transmitindo_desde?: string | null
          tributos_aprox?: number | null
          valor_total?: number
          venda_id?: string
          xml_path?: string | null
          xmotivo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nfce_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nfce_terminal_id_fkey"
            columns: ["terminal_id"]
            referencedRelation: "terminais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nfce_venda_id_fkey"
            columns: ["venda_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      nfce_itens_tributos: {
        Row: {
          base: number
          cclass_trib: string | null
          cst: string | null
          modo: string
          n_item: number
          nfce_id: string
          p_cbs: number | null
          p_cbs_sn: number | null
          p_ibs_mun: number | null
          p_ibs_sn: number | null
          p_ibs_uf: number | null
          rtc_versao: string | null
          tributos_aprox: number | null
          v_cbs: number | null
          v_cbs_sn: number | null
          v_ibs: number | null
          v_ibs_mun: number | null
          v_ibs_sn: number | null
          v_ibs_uf: number | null
          venda_item_id: string | null
        }
        Insert: {
          base: number
          cclass_trib?: string | null
          cst?: string | null
          modo: string
          n_item: number
          nfce_id: string
          p_cbs?: number | null
          p_cbs_sn?: number | null
          p_ibs_mun?: number | null
          p_ibs_sn?: number | null
          p_ibs_uf?: number | null
          rtc_versao?: string | null
          tributos_aprox?: number | null
          v_cbs?: number | null
          v_cbs_sn?: number | null
          v_ibs?: number | null
          v_ibs_mun?: number | null
          v_ibs_sn?: number | null
          v_ibs_uf?: number | null
          venda_item_id?: string | null
        }
        Update: {
          base?: number
          cclass_trib?: string | null
          cst?: string | null
          modo?: string
          n_item?: number
          nfce_id?: string
          p_cbs?: number | null
          p_cbs_sn?: number | null
          p_ibs_mun?: number | null
          p_ibs_sn?: number | null
          p_ibs_uf?: number | null
          rtc_versao?: string | null
          tributos_aprox?: number | null
          v_cbs?: number | null
          v_cbs_sn?: number | null
          v_ibs?: number | null
          v_ibs_mun?: number | null
          v_ibs_sn?: number | null
          v_ibs_uf?: number | null
          venda_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nfce_itens_tributos_nfce_id_fkey"
            columns: ["nfce_id"]
            referencedRelation: "nfce"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nfce_itens_tributos_venda_item_id_fkey"
            columns: ["venda_item_id"]
            referencedRelation: "venda_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      nota_compra_itens: {
        Row: {
          codigo_fornecedor: string | null
          descricao: string
          entrou: boolean
          gtin: string | null
          id: string
          n_item: number
          nota_id: string
          produto_id: string | null
          quantidade: number
          unidade: string | null
          valor_unitario: number
        }
        Insert: {
          codigo_fornecedor?: string | null
          descricao: string
          entrou?: boolean
          gtin?: string | null
          id?: string
          n_item: number
          nota_id: string
          produto_id?: string | null
          quantidade: number
          unidade?: string | null
          valor_unitario: number
        }
        Update: {
          codigo_fornecedor?: string | null
          descricao?: string
          entrou?: boolean
          gtin?: string | null
          id?: string
          n_item?: number
          nota_id?: string
          produto_id?: string | null
          quantidade?: number
          unidade?: string | null
          valor_unitario?: number
        }
        Relationships: [
          {
            foreignKeyName: "nota_compra_itens_nota_id_fkey"
            columns: ["nota_id"]
            referencedRelation: "notas_compra"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nota_compra_itens_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      notas_compra: {
        Row: {
          chave: string | null
          cnpj_emitente: string
          criado_em: string
          data_emissao: string | null
          destino: string
          fornecedor_id: string | null
          id: string
          loja_id: string
          numero: string
          serie: string | null
          usuario_id: string | null
          valor_total: number
          xml: string | null
        }
        Insert: {
          chave?: string | null
          cnpj_emitente: string
          criado_em?: string
          data_emissao?: string | null
          destino: string
          fornecedor_id?: string | null
          id?: string
          loja_id: string
          numero: string
          serie?: string | null
          usuario_id?: string | null
          valor_total: number
          xml?: string | null
        }
        Update: {
          chave?: string | null
          cnpj_emitente?: string
          criado_em?: string
          data_emissao?: string | null
          destino?: string
          fornecedor_id?: string | null
          id?: string
          loja_id?: string
          numero?: string
          serie?: string | null
          usuario_id?: string | null
          valor_total?: number
          xml?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notas_compra_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_compra_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_compra_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      numeracoes: {
        Row: {
          loja_id: string
          serie: number
          tipo: string
          ultimo: number
        }
        Insert: {
          loja_id: string
          serie?: number
          tipo: string
          ultimo?: number
        }
        Update: {
          loja_id?: string
          serie?: number
          tipo?: string
          ultimo?: number
        }
        Relationships: [
          {
            foreignKeyName: "numeracoes_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_eventos: {
        Row: {
          colaborador_id: string | null
          criado_em: string
          de: string | null
          id: string
          para: string
          pedido_id: string
          usuario_id: string | null
        }
        Insert: {
          colaborador_id?: string | null
          criado_em?: string
          de?: string | null
          id?: string
          para: string
          pedido_id: string
          usuario_id?: string | null
        }
        Update: {
          colaborador_id?: string | null
          criado_em?: string
          de?: string | null
          id?: string
          para?: string
          pedido_id?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedido_eventos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            referencedRelation: "pedidos_site"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_eventos_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos_site: {
        Row: {
          atualizado_em: string
          bairro: string | null
          cancelado_em: string | null
          cliente_id: string | null
          cliente_nascimento: string
          cliente_nome: string
          cliente_whatsapp: string
          codigo: string
          colaborador_id: string | null
          complemento: string | null
          concluido_em: string | null
          criado_em: string
          desconto_pix: number
          desconto_promocao: number
          forma_pagamento: string
          horario: string | null
          id: string
          loja_id: string
          motivo_cancelamento: string | null
          numero: number
          numero_endereco: string | null
          observacao: string | null
          origem: string
          pago: boolean
          parcelas: number
          referencia: string | null
          rua: string | null
          situacao: string
          subtotal: number
          taxa_entrega: number
          tipo_entrega: string
          total: number
          troco_para: number | null
          uuid_local: string | null
          venda_id: string
        }
        Insert: {
          atualizado_em?: string
          bairro?: string | null
          cancelado_em?: string | null
          cliente_id?: string | null
          cliente_nascimento: string
          cliente_nome: string
          cliente_whatsapp: string
          codigo: string
          colaborador_id?: string | null
          complemento?: string | null
          concluido_em?: string | null
          criado_em?: string
          desconto_pix?: number
          desconto_promocao?: number
          forma_pagamento: string
          horario?: string | null
          id?: string
          loja_id: string
          motivo_cancelamento?: string | null
          numero: number
          numero_endereco?: string | null
          observacao?: string | null
          origem?: string
          pago?: boolean
          parcelas?: number
          referencia?: string | null
          rua?: string | null
          situacao?: string
          subtotal: number
          taxa_entrega?: number
          tipo_entrega: string
          total: number
          troco_para?: number | null
          uuid_local?: string | null
          venda_id: string
        }
        Update: {
          atualizado_em?: string
          bairro?: string | null
          cancelado_em?: string | null
          cliente_id?: string | null
          cliente_nascimento?: string
          cliente_nome?: string
          cliente_whatsapp?: string
          codigo?: string
          colaborador_id?: string | null
          complemento?: string | null
          concluido_em?: string | null
          criado_em?: string
          desconto_pix?: number
          desconto_promocao?: number
          forma_pagamento?: string
          horario?: string | null
          id?: string
          loja_id?: string
          motivo_cancelamento?: string | null
          numero?: number
          numero_endereco?: string | null
          observacao?: string | null
          origem?: string
          pago?: boolean
          parcelas?: number
          referencia?: string | null
          rua?: string | null
          situacao?: string
          subtotal?: number
          taxa_entrega?: number
          tipo_entrega?: string
          total?: number
          troco_para?: number | null
          uuid_local?: string | null
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_site_cliente_id_fkey"
            columns: ["cliente_id"]
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_site_colaborador_id_fkey"
            columns: ["colaborador_id"]
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_site_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_site_venda_id_fkey"
            columns: ["venda_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      perfil_permissoes: {
        Row: {
          chave: string
          perfil_id: string
        }
        Insert: {
          chave: string
          perfil_id: string
        }
        Update: {
          chave?: string
          perfil_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "perfil_permissoes_chave_fkey"
            columns: ["chave"]
            referencedRelation: "permissoes"
            referencedColumns: ["chave"]
          },
          {
            foreignKeyName: "perfil_permissoes_perfil_id_fkey"
            columns: ["perfil_id"]
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      perfis: {
        Row: {
          autoriza_caixa: boolean
          codigo: string
          criado_em: string
          eh_administrador: boolean
          id: string
          limite_desconto: number
          nome: string
          ordem: number
        }
        Insert: {
          autoriza_caixa?: boolean
          codigo: string
          criado_em?: string
          eh_administrador?: boolean
          id?: string
          limite_desconto?: number
          nome: string
          ordem?: number
        }
        Update: {
          autoriza_caixa?: boolean
          codigo?: string
          criado_em?: string
          eh_administrador?: boolean
          id?: string
          limite_desconto?: number
          nome?: string
          ordem?: number
        }
        Relationships: []
      }
      permissoes: {
        Row: {
          area: string
          chave: string
          descricao: string
          ordem: number
          tipo_senha: string
        }
        Insert: {
          area: string
          chave: string
          descricao: string
          ordem?: number
          tipo_senha?: string
        }
        Update: {
          area?: string
          chave?: string
          descricao?: string
          ordem?: number
          tipo_senha?: string
        }
        Relationships: []
      }
      produto_fornecedor_codigo: {
        Row: {
          codigo: string
          fornecedor_id: string
          produto_id: string
        }
        Insert: {
          codigo: string
          fornecedor_id: string
          produto_id: string
        }
        Update: {
          codigo?: string
          fornecedor_id?: string
          produto_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "produto_fornecedor_codigo_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produto_fornecedor_codigo_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      produtos: {
        Row: {
          ativo: boolean
          atualizado_em: string
          atualizado_por: string | null
          busca: string
          categoria_id: string | null
          cclass_trib: string | null
          cest: string | null
          cfop: string | null
          codigo: number
          codigo_barras: string | null
          criado_em: string
          criado_por: string | null
          csosn: string | null
          cst_ibscbs: string | null
          custo: number
          desconto_max_pct: number
          descricao: string
          fornecedor_id: string | null
          foto_path: string | null
          id: string
          localizacao: string | null
          marca_id: string | null
          ncm: string | null
          origem: number
          preco_atacado: number | null
          preco_venda: number
          qtd_min_atacado: number | null
          referencia: string | null
          site_destaque: boolean
          site_promocao: boolean
          st_bc_ret_unit: number | null
          st_icms_ret_unit: number | null
          st_p_consumidor: number | null
          tamanho: string | null
          tipo_papel: string | null
          unidade: string
          unidade_tributavel: string | null
          visivel_site: boolean
        }
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          busca?: string
          categoria_id?: string | null
          cclass_trib?: string | null
          cest?: string | null
          cfop?: string | null
          codigo?: number
          codigo_barras?: string | null
          criado_em?: string
          criado_por?: string | null
          csosn?: string | null
          cst_ibscbs?: string | null
          custo: number
          desconto_max_pct?: number
          descricao: string
          fornecedor_id?: string | null
          foto_path?: string | null
          id?: string
          localizacao?: string | null
          marca_id?: string | null
          ncm?: string | null
          origem?: number
          preco_atacado?: number | null
          preco_venda: number
          qtd_min_atacado?: number | null
          referencia?: string | null
          site_destaque?: boolean
          site_promocao?: boolean
          st_bc_ret_unit?: number | null
          st_icms_ret_unit?: number | null
          st_p_consumidor?: number | null
          tamanho?: string | null
          tipo_papel?: string | null
          unidade?: string
          unidade_tributavel?: string | null
          visivel_site?: boolean
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          atualizado_por?: string | null
          busca?: string
          categoria_id?: string | null
          cclass_trib?: string | null
          cest?: string | null
          cfop?: string | null
          codigo?: number
          codigo_barras?: string | null
          criado_em?: string
          criado_por?: string | null
          csosn?: string | null
          cst_ibscbs?: string | null
          custo?: number
          desconto_max_pct?: number
          descricao?: string
          fornecedor_id?: string | null
          foto_path?: string | null
          id?: string
          localizacao?: string | null
          marca_id?: string | null
          ncm?: string | null
          origem?: number
          preco_atacado?: number | null
          preco_venda?: number
          qtd_min_atacado?: number | null
          referencia?: string | null
          site_destaque?: boolean
          site_promocao?: boolean
          st_bc_ret_unit?: number | null
          st_icms_ret_unit?: number | null
          st_p_consumidor?: number | null
          tamanho?: string | null
          tipo_papel?: string | null
          unidade?: string
          unidade_tributavel?: string | null
          visivel_site?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "produtos_atualizado_por_fkey"
            columns: ["atualizado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produtos_categoria_id_fkey"
            columns: ["categoria_id"]
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produtos_criado_por_fkey"
            columns: ["criado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produtos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produtos_marca_id_fkey"
            columns: ["marca_id"]
            referencedRelation: "marcas"
            referencedColumns: ["id"]
          },
        ]
      }
      recibos: {
        Row: {
          cliente_id: string | null
          conteudo: Json
          criado_em: string
          desfeito: boolean
          id: string
          loja_id: string
          numero: number
          substitui_recibo_id: string | null
          substituido_por_id: string | null
        }
        Insert: {
          cliente_id?: string | null
          conteudo: Json
          criado_em?: string
          desfeito?: boolean
          id?: string
          loja_id: string
          numero: number
          substitui_recibo_id?: string | null
          substituido_por_id?: string | null
        }
        Update: {
          cliente_id?: string | null
          conteudo?: Json
          criado_em?: string
          desfeito?: boolean
          id?: string
          loja_id?: string
          numero?: number
          substitui_recibo_id?: string | null
          substituido_por_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recibos_cliente_id_fkey"
            columns: ["cliente_id"]
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_substitui_recibo_id_fkey"
            columns: ["substitui_recibo_id"]
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_substituido_por_id_fkey"
            columns: ["substituido_por_id"]
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
        ]
      }
      reservas: {
        Row: {
          atualizado_em: string
          loja_id: string
          produto_id: string
          quantidade: number
          venda_id: string
        }
        Insert: {
          atualizado_em?: string
          loja_id: string
          produto_id: string
          quantidade: number
          venda_id: string
        }
        Update: {
          atualizado_em?: string
          loja_id?: string
          produto_id?: string
          quantidade?: number
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservas_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservas_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservas_venda_id_fkey"
            columns: ["venda_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      rtc_aliquotas: {
        Row: {
          cbs: number | null
          fonte: string
          ibs_mun: number
          ibs_uf: number
          vigencia_fim: string | null
          vigencia_inicio: string
        }
        Insert: {
          cbs?: number | null
          fonte: string
          ibs_mun: number
          ibs_uf: number
          vigencia_fim?: string | null
          vigencia_inicio: string
        }
        Update: {
          cbs?: number | null
          fonte?: string
          ibs_mun?: number
          ibs_uf?: number
          vigencia_fim?: string | null
          vigencia_inicio?: string
        }
        Relationships: []
      }
      tabelas_rtc: {
        Row: {
          codigo: string
          dados: Json | null
          descricao: string | null
          id: string
          tabela: string
          versao: string
          vigencia_fim: string | null
          vigencia_inicio: string | null
        }
        Insert: {
          codigo: string
          dados?: Json | null
          descricao?: string | null
          id?: string
          tabela: string
          versao: string
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Update: {
          codigo?: string
          dados?: Json | null
          descricao?: string | null
          id?: string
          tabela?: string
          versao?: string
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Relationships: []
      }
      tabelas_rtc_versoes: {
        Row: {
          contagens: Json
          data_referencia: string
          data_versao_db: string | null
          descricao: string | null
          sincronizado_em: string
          versao: string
          versao_app: string | null
        }
        Insert: {
          contagens?: Json
          data_referencia: string
          data_versao_db?: string | null
          descricao?: string | null
          sincronizado_em?: string
          versao: string
          versao_app?: string | null
        }
        Update: {
          contagens?: Json
          data_referencia?: string
          data_versao_db?: string | null
          descricao?: string | null
          sincronizado_em?: string
          versao?: string
          versao_app?: string | null
        }
        Relationships: []
      }
      tarefas: {
        Row: {
          colaborador_id: string
          criado_em: string
          criado_por: string | null
          feita: boolean
          feita_em: string | null
          id: string
          texto: string
        }
        Insert: {
          colaborador_id: string
          criado_em?: string
          criado_por?: string | null
          feita?: boolean
          feita_em?: string | null
          id?: string
          texto: string
        }
        Update: {
          colaborador_id?: string
          criado_em?: string
          criado_por?: string | null
          feita?: boolean
          feita_em?: string | null
          id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "tarefas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tarefas_criado_por_fkey"
            columns: ["criado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      tentativas_senha: {
        Row: {
          alvo_id: string
          criado_em: string
          id: number
          ok: boolean
          origem: string
          solicitante_id: string
        }
        Insert: {
          alvo_id: string
          criado_em?: string
          id?: never
          ok: boolean
          origem: string
          solicitante_id: string
        }
        Update: {
          alvo_id?: string
          criado_em?: string
          id?: never
          ok?: boolean
          origem?: string
          solicitante_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tentativas_senha_alvo_id_fkey"
            columns: ["alvo_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tentativas_senha_solicitante_id_fkey"
            columns: ["solicitante_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      terminais: {
        Row: {
          ativo: boolean
          criado_em: string
          id: string
          loja_id: string
          nome: string | null
          numero: number
          serie_nfce: number
          usuario_fixo_id: string | null
        }
        Insert: {
          ativo?: boolean
          criado_em?: string
          id?: string
          loja_id: string
          nome?: string | null
          numero: number
          serie_nfce: number
          usuario_fixo_id?: string | null
        }
        Update: {
          ativo?: boolean
          criado_em?: string
          id?: string
          loja_id?: string
          nome?: string | null
          numero?: number
          serie_nfce?: number
          usuario_fixo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "terminais_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "terminais_usuario_fixo_fk"
            columns: ["usuario_fixo_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      titulos: {
        Row: {
          cancelado_em: string | null
          cliente_id: string | null
          criado_em: string
          id: string
          juros_desde: string
          juros_pendente: number
          loja_id: string
          multa_cobrada: boolean
          multa_pendente: number
          parcela: number
          principal_aberto: number
          quitado_em: string | null
          situacao: string
          total_parcelas: number
          valor: number
          vencimento: string
          venda_id: string
        }
        Insert: {
          cancelado_em?: string | null
          cliente_id?: string | null
          criado_em?: string
          id?: string
          juros_desde: string
          juros_pendente?: number
          loja_id: string
          multa_cobrada?: boolean
          multa_pendente?: number
          parcela: number
          principal_aberto: number
          quitado_em?: string | null
          situacao?: string
          total_parcelas: number
          valor: number
          vencimento: string
          venda_id: string
        }
        Update: {
          cancelado_em?: string | null
          cliente_id?: string | null
          criado_em?: string
          id?: string
          juros_desde?: string
          juros_pendente?: number
          loja_id?: string
          multa_cobrada?: boolean
          multa_pendente?: number
          parcela?: number
          principal_aberto?: number
          quitado_em?: string | null
          situacao?: string
          total_parcelas?: number
          valor?: number
          vencimento?: string
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "titulos_cliente_id_fkey"
            columns: ["cliente_id"]
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "titulos_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "titulos_venda_id_fkey"
            columns: ["venda_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      transferencia_itens: {
        Row: {
          custo_unitario: number
          desfeito_em: string | null
          desfeito_por: string | null
          id: string
          motivo_desfazer: string | null
          produto_id: string
          quantidade: number
          transferencia_id: string
        }
        Insert: {
          custo_unitario: number
          desfeito_em?: string | null
          desfeito_por?: string | null
          id?: string
          motivo_desfazer?: string | null
          produto_id: string
          quantidade: number
          transferencia_id: string
        }
        Update: {
          custo_unitario?: number
          desfeito_em?: string | null
          desfeito_por?: string | null
          id?: string
          motivo_desfazer?: string | null
          produto_id?: string
          quantidade?: number
          transferencia_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transferencia_itens_desfeito_por_fkey"
            columns: ["desfeito_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transferencia_itens_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transferencia_itens_transferencia_id_fkey"
            columns: ["transferencia_id"]
            referencedRelation: "transferencias"
            referencedColumns: ["id"]
          },
        ]
      }
      transferencias: {
        Row: {
          criado_em: string
          destino: string
          id: string
          loja_id: string
          numero: number
          observacao: string | null
          origem: string
          usuario_id: string
          uuid_local: string | null
        }
        Insert: {
          criado_em?: string
          destino: string
          id?: string
          loja_id: string
          numero: number
          observacao?: string | null
          origem: string
          usuario_id: string
          uuid_local?: string | null
        }
        Update: {
          criado_em?: string
          destino?: string
          id?: string
          loja_id?: string
          numero?: number
          observacao?: string | null
          origem?: string
          usuario_id?: string
          uuid_local?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transferencias_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transferencias_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      troca_itens: {
        Row: {
          id: string
          produto_id: string
          quantidade: number
          troca_id: string
          valor_unitario: number
          venda_item_id: string
          volta_estoque: boolean
        }
        Insert: {
          id?: string
          produto_id: string
          quantidade: number
          troca_id: string
          valor_unitario: number
          venda_item_id: string
          volta_estoque?: boolean
        }
        Update: {
          id?: string
          produto_id?: string
          quantidade?: number
          troca_id?: string
          valor_unitario?: number
          venda_item_id?: string
          volta_estoque?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "troca_itens_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_itens_troca_id_fkey"
            columns: ["troca_id"]
            referencedRelation: "trocas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "troca_itens_venda_item_id_fkey"
            columns: ["venda_item_id"]
            referencedRelation: "venda_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      trocas: {
        Row: {
          autorizador_id: string | null
          caixa_id: string | null
          criado_em: string
          desfeita_em: string | null
          id: string
          loja_id: string
          numero: number
          situacao: string
          sobra_credito: number
          ticket: string | null
          usuario_id: string
          uuid_local: string | null
          valor_credito: number
          venda_destino_id: string | null
          venda_origem_id: string
        }
        Insert: {
          autorizador_id?: string | null
          caixa_id?: string | null
          criado_em?: string
          desfeita_em?: string | null
          id?: string
          loja_id: string
          numero: number
          situacao?: string
          sobra_credito?: number
          ticket?: string | null
          usuario_id: string
          uuid_local?: string | null
          valor_credito: number
          venda_destino_id?: string | null
          venda_origem_id: string
        }
        Update: {
          autorizador_id?: string | null
          caixa_id?: string | null
          criado_em?: string
          desfeita_em?: string | null
          id?: string
          loja_id?: string
          numero?: number
          situacao?: string
          sobra_credito?: number
          ticket?: string | null
          usuario_id?: string
          uuid_local?: string | null
          valor_credito?: number
          venda_destino_id?: string | null
          venda_origem_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trocas_autorizador_id_fkey"
            columns: ["autorizador_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_caixa_fk"
            columns: ["caixa_id"]
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_venda_destino_id_fkey"
            columns: ["venda_destino_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trocas_venda_origem_id_fkey"
            columns: ["venda_origem_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      usuario_permissoes: {
        Row: {
          chave: string
          permitido: boolean
          usuario_id: string
        }
        Insert: {
          chave: string
          permitido: boolean
          usuario_id: string
        }
        Update: {
          chave?: string
          permitido?: boolean
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usuario_permissoes_chave_fkey"
            columns: ["chave"]
            referencedRelation: "permissoes"
            referencedColumns: ["chave"]
          },
          {
            foreignKeyName: "usuario_permissoes_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      usuarios: {
        Row: {
          ativo: boolean
          atualizado_em: string
          auth_id: string | null
          criado_em: string
          criado_por: string | null
          email: string | null
          id: string
          login: string
          loja_id: string | null
          nome: string
          perfil_id: string
          principal: boolean
          senha_hash: string | null
          terminal_fixo_id: string | null
        }
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          auth_id?: string | null
          criado_em?: string
          criado_por?: string | null
          email?: string | null
          id?: string
          login: string
          loja_id?: string | null
          nome: string
          perfil_id: string
          principal?: boolean
          senha_hash?: string | null
          terminal_fixo_id?: string | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          auth_id?: string | null
          criado_em?: string
          criado_por?: string | null
          email?: string | null
          id?: string
          login?: string
          loja_id?: string | null
          nome?: string
          perfil_id?: string
          principal?: boolean
          senha_hash?: string | null
          terminal_fixo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "usuarios_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usuarios_perfil_id_fkey"
            columns: ["perfil_id"]
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usuarios_terminal_fixo_id_fkey"
            columns: ["terminal_fixo_id"]
            referencedRelation: "terminais"
            referencedColumns: ["id"]
          },
        ]
      }
      venda_itens: {
        Row: {
          cancelado: boolean
          cancelado_em: string | null
          cancelado_por: string | null
          codigo: number
          criado_em: string
          criado_por: string | null
          custo_unitario: number | null
          desconto_autorizado: boolean
          descricao: string
          id: string
          preco_tabela: number
          preco_unitario: number
          produto_id: string
          quantidade: number
          total: number | null
          unidade: string
          venda_id: string
        }
        Insert: {
          cancelado?: boolean
          cancelado_em?: string | null
          cancelado_por?: string | null
          codigo: number
          criado_em?: string
          criado_por?: string | null
          custo_unitario?: number | null
          desconto_autorizado?: boolean
          descricao: string
          id?: string
          preco_tabela: number
          preco_unitario: number
          produto_id: string
          quantidade: number
          total?: number | null
          unidade?: string
          venda_id: string
        }
        Update: {
          cancelado?: boolean
          cancelado_em?: string | null
          cancelado_por?: string | null
          codigo?: number
          criado_em?: string
          criado_por?: string | null
          custo_unitario?: number | null
          desconto_autorizado?: boolean
          descricao?: string
          id?: string
          preco_tabela?: number
          preco_unitario?: number
          produto_id?: string
          quantidade?: number
          total?: number | null
          unidade?: string
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venda_itens_cancelado_por_fkey"
            columns: ["cancelado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_itens_criado_por_fkey"
            columns: ["criado_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_itens_produto_id_fkey"
            columns: ["produto_id"]
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_itens_venda_id_fkey"
            columns: ["venda_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      venda_pagamentos: {
        Row: {
          ativo: boolean
          criado_em: string
          forma_id: string
          id: string
          nsu: string | null
          parcelas: number
          substituido_em: string | null
          tipo: string
          valor: number
          venda_id: string
        }
        Insert: {
          ativo?: boolean
          criado_em?: string
          forma_id: string
          id?: string
          nsu?: string | null
          parcelas?: number
          substituido_em?: string | null
          tipo: string
          valor: number
          venda_id: string
        }
        Update: {
          ativo?: boolean
          criado_em?: string
          forma_id?: string
          id?: string
          nsu?: string | null
          parcelas?: number
          substituido_em?: string | null
          tipo?: string
          valor?: number
          venda_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venda_pagamentos_forma_fk"
            columns: ["forma_id"]
            referencedRelation: "formas_pagamento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venda_pagamentos_venda_id_fkey"
            columns: ["venda_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
        ]
      }
      vendas: {
        Row: {
          aberta_em: string
          acrescimo_valor: number
          caixa_id: string | null
          cancelada_em: string | null
          cancelada_por: string | null
          cliente_id: string | null
          colaborador_id: string | null
          cpf_na_nota: string | null
          credito_troca: number
          criada_em_local: string | null
          desconto_itens: number
          desconto_valor: number
          devolvido_valor: number
          finalizada_em: string | null
          finalizada_por: string | null
          id: string
          loja_id: string
          nfce_importada_id: string | null
          numero: number | null
          observacao: string | null
          origem: string
          origem_dav_id: string | null
          qtd_itens: number
          serie: number
          situacao: string
          subtotal: number
          terminal_id: string | null
          tipo: string
          total: number
          troco: number
          usuario_id: string | null
          uuid_local: string | null
        }
        Insert: {
          aberta_em?: string
          acrescimo_valor?: number
          caixa_id?: string | null
          cancelada_em?: string | null
          cancelada_por?: string | null
          cliente_id?: string | null
          colaborador_id?: string | null
          cpf_na_nota?: string | null
          credito_troca?: number
          criada_em_local?: string | null
          desconto_itens?: number
          desconto_valor?: number
          devolvido_valor?: number
          finalizada_em?: string | null
          finalizada_por?: string | null
          id?: string
          loja_id: string
          nfce_importada_id?: string | null
          numero?: number | null
          observacao?: string | null
          origem?: string
          origem_dav_id?: string | null
          qtd_itens?: number
          serie?: number
          situacao?: string
          subtotal?: number
          terminal_id?: string | null
          tipo: string
          total?: number
          troco?: number
          usuario_id?: string | null
          uuid_local?: string | null
        }
        Update: {
          aberta_em?: string
          acrescimo_valor?: number
          caixa_id?: string | null
          cancelada_em?: string | null
          cancelada_por?: string | null
          cliente_id?: string | null
          colaborador_id?: string | null
          cpf_na_nota?: string | null
          credito_troca?: number
          criada_em_local?: string | null
          desconto_itens?: number
          desconto_valor?: number
          devolvido_valor?: number
          finalizada_em?: string | null
          finalizada_por?: string | null
          id?: string
          loja_id?: string
          nfce_importada_id?: string | null
          numero?: number | null
          observacao?: string | null
          origem?: string
          origem_dav_id?: string | null
          qtd_itens?: number
          serie?: number
          situacao?: string
          subtotal?: number
          terminal_id?: string | null
          tipo?: string
          total?: number
          troco?: number
          usuario_id?: string | null
          uuid_local?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendas_caixa_fk"
            columns: ["caixa_id"]
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_cancelada_por_fkey"
            columns: ["cancelada_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_cliente_fk"
            columns: ["cliente_id"]
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_colaborador_fk"
            columns: ["colaborador_id"]
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_finalizada_por_fkey"
            columns: ["finalizada_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_nfce_importada_id_fkey"
            columns: ["nfce_importada_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_origem_dav_id_fkey"
            columns: ["origem_dav_id"]
            referencedRelation: "vendas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_terminal_id_fkey"
            columns: ["terminal_id"]
            referencedRelation: "terminais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_usuario_id_fkey"
            columns: ["usuario_id"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      vendas_offline_pendentes: {
        Row: {
          codigo: string | null
          criada_em_local: string | null
          decisao: string | null
          id: string
          loja_id: string | null
          motivo: string
          payload: Json
          recebida_em: string
          recebida_por: string | null
          resolvida_em: string | null
          resolvida_por: string | null
          tentativas: number
          terminal_id: string | null
          uuid_local: string
        }
        Insert: {
          codigo?: string | null
          criada_em_local?: string | null
          decisao?: string | null
          id?: string
          loja_id?: string | null
          motivo: string
          payload: Json
          recebida_em?: string
          recebida_por?: string | null
          resolvida_em?: string | null
          resolvida_por?: string | null
          tentativas?: number
          terminal_id?: string | null
          uuid_local: string
        }
        Update: {
          codigo?: string | null
          criada_em_local?: string | null
          decisao?: string | null
          id?: string
          loja_id?: string | null
          motivo?: string
          payload?: Json
          recebida_em?: string
          recebida_por?: string | null
          resolvida_em?: string | null
          resolvida_por?: string | null
          tentativas?: number
          terminal_id?: string | null
          uuid_local?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendas_offline_pendentes_loja_id_fkey"
            columns: ["loja_id"]
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_offline_pendentes_recebida_por_fkey"
            columns: ["recebida_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_offline_pendentes_resolvida_por_fkey"
            columns: ["resolvida_por"]
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_offline_pendentes_terminal_id_fkey"
            columns: ["terminal_id"]
            referencedRelation: "terminais"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      abandonar_nfce_rejeitada: {
        Args: { p_motivo: string; p_token?: string; p_venda_id: string }
        Returns: undefined
      }
      abrir_caixa: {
        Args: { p_fundo_troco?: number; p_senha: string; p_terminal_id: string }
        Returns: string
      }
      abrir_chamado: {
        Args: {
          p_categoria: string
          p_descricao?: string
          p_loja_id?: string
          p_para_perfil?: string
          p_para_usuario?: string
          p_titulo: string
        }
        Returns: string
      }
      abrir_venda: {
        Args: { p_terminal_id: string; p_tipo?: string; p_uuid_local?: string }
        Returns: string
      }
      agora: { Args: never; Returns: string }
      ajustar_credito_cliente: {
        Args: {
          p_cliente_id: string
          p_motivo: string
          p_tipo: string
          p_token?: string
          p_valor: number
        }
        Returns: string
      }
      alterar_forma_pagamento: {
        Args: { p_pagamentos: Json; p_token?: string; p_venda_id: string }
        Returns: undefined
      }
      alterar_limite_prazo: {
        Args: {
          p_bloqueado: boolean
          p_cliente_id: string
          p_limite: number
          p_token?: string
        }
        Returns: string
      }
      alterar_preco_item: {
        Args: { p_item_id: string; p_preco_unitario: number; p_token?: string }
        Returns: {
          desconto_pct: number
          precisou_autorizar: boolean
        }[]
      }
      atualizar_chamado: {
        Args: { p_chamado_id: string; p_resposta?: string; p_situacao: string }
        Returns: undefined
      }
      atualizar_pedido: {
        Args: {
          p_colaborador_id?: string
          p_motivo?: string
          p_pedido_id: string
          p_situacao?: string
        }
        Returns: undefined
      }
      autorizadores: {
        Args: { p_acao: string; p_loja_id?: string }
        Returns: {
          id: string
          nome: string
          perfil: string
        }[]
      }
      autorizar: {
        Args: {
          p_acao: string
          p_autorizador_id: string
          p_motivo?: string
          p_senha: string
        }
        Returns: string
      }
      buscar_clientes: {
        Args: { p_limite?: number; p_texto: string }
        Returns: {
          aniversario_dias: number
          bloqueado: boolean
          documento_confere: boolean
          etiquetas: string[]
          id: string
          nome: string
          telefone: string
          tipo_busca: string
        }[]
      }
      buscar_produtos: {
        Args: { p_limite?: number; p_loja_id: string; p_texto: string }
        Returns: {
          categoria: string
          codigo: number
          codigo_barras: string
          codigo_formatado: string
          desconto_max_pct: number
          descricao: string
          disponivel: number
          exato: boolean
          foto_path: string
          frente: number
          fundo: number
          id: string
          marca: string
          minimo_frente: number
          preco_atacado: number
          preco_venda: number
          qtd_min_atacado: number
          reservado: number
          unidade: string
        }[]
      }
      cadastrar_cliente: {
        Args: { p_dados: Json; p_loja_id?: string }
        Returns: string
      }
      caixa_geral: {
        Args: {
          p_ate: string
          p_de: string
          p_loja_id: string
          p_operador_id?: string
        }
        Returns: {
          caixa_id: string
          categoria: string
          conta: string
          data: string
          descricao: string
          id: string
          tipo: string
          usuario: string
          usuario_id: string
          valor: number
        }[]
      }
      caixas_do_dia: {
        Args: { p_data?: string; p_loja_id: string }
        Returns: {
          aberto_em: string
          fechado_em: string
          id: string
          operador: string
          operador_id: string
          situacao: string
          tem_divergencia: boolean
          terminal: number
          vendido: number
        }[]
      }
      cancelar_item: {
        Args: { p_item_id: string; p_token?: string }
        Returns: undefined
      }
      cancelar_nfce: {
        Args: { p_justificativa: string; p_nfce_id: string; p_token?: string }
        Returns: string
      }
      cancelar_venda_aberta: {
        Args: { p_token?: string; p_venda_id: string }
        Returns: undefined
      }
      cancelar_venda_finalizada: {
        Args: {
          p_motivo: string
          p_observacao?: string
          p_token?: string
          p_venda_id: string
        }
        Returns: string
      }
      clientes_contagens: {
        Args: never
        Returns: {
          aniversariantes: number
          inativos: number
          recorrentes: number
          sumidos: number
          todos: number
          vip: number
        }[]
      }
      clientes_lista: {
        Args: {
          p_busca?: string
          p_filtro?: string
          p_limite?: number
          p_offset?: number
        }
        Returns: {
          bloqueado: boolean
          cidade: string
          compras: number
          etiquetas: string[]
          id: string
          nome: string
          telefone: string
          total_gasto: number
          uf: string
          ultima_compra: string
        }[]
      }
      clientes_quadros: { Args: { p_loja_id?: string }; Returns: Json }
      colaborador_assumir_pedido: {
        Args: { p_pedido_id: string; p_sessao: string }
        Returns: undefined
      }
      colaborador_avancar_pedido: {
        Args: {
          p_motivo?: string
          p_pedido_id: string
          p_sessao: string
          p_situacao: string
        }
        Returns: undefined
      }
      colaborador_comissoes: { Args: { p_sessao: string }; Returns: Json }
      colaborador_entrar: {
        Args: { p_colaborador: string; p_loja: string; p_pin: string }
        Returns: {
          colaborador_id: string
          erro: string
          expira_em: string
          loja: string
          nome: string
          sessao: string
          slug: string
        }[]
      }
      colaborador_estoque: {
        Args: { p_busca?: string; p_sessao: string }
        Returns: {
          categoria: string
          codigo: number
          descricao: string
          disponivel: number
          frente: number
          id: string
          minimo: number
          preco: number
          reservado: number
        }[]
      }
      colaborador_inicio: { Args: { p_sessao: string }; Returns: Json }
      colaborador_pedidos: {
        Args: { p_filtro?: string; p_sessao: string }
        Returns: Json
      }
      colaborador_sair: { Args: { p_sessao: string }; Returns: undefined }
      colaborador_tarefa: {
        Args: { p_feita: boolean; p_sessao: string; p_tarefa_id: string }
        Returns: undefined
      }
      colaborador_venda_balcao: {
        Args: {
          p_cliente_nome?: string
          p_forma?: string
          p_itens: Json
          p_sessao: string
          p_whatsapp?: string
        }
        Returns: string
      }
      config_fiscal: { Args: { p_loja_id: string }; Returns: Json }
      contas_pagar_lista: {
        Args: {
          p_ate?: string
          p_de?: string
          p_loja_id: string
          p_situacao?: string
        }
        Returns: {
          categoria: string
          descricao: string
          documento: string
          falta: number
          fornecedor: string
          id: string
          pago_valor: number
          situacao: string
          valor: number
          vencida: boolean
          vencimento: string
        }[]
      }
      contas_receber_lista: {
        Args: { p_busca?: string; p_filtro?: string; p_loja_id: string }
        Returns: {
          cliente_id: string
          em_aberto: number
          limite: number
          nome: string
          proximo_vencimento: string
          situacao: string
          telefone: string
          uso_limite_pct: number
          vencido: number
        }[]
      }
      contas_receber_quadros: { Args: { p_loja_id: string }; Returns: Json }
      creditos_cliente: {
        Args: { p_cliente_id: string }
        Returns: {
          criado_em: string
          documento: string
          id: string
          motivo: string
          origem: string
          saldo_depois: number
          usuario: string
          valor: number
        }[]
      }
      dar_baixa: {
        Args: {
          p_desconto?: number
          p_dispensar_multa_juros?: boolean
          p_pagamentos: Json
          p_substitui_recibo_id?: string
          p_titulo_ids: string[]
          p_token?: string
          p_token_desconto?: string
          p_token_dispensa?: string
          p_uuid_local?: string
          p_valor_pago: number
        }
        Returns: string
      }
      definir_cliente_venda: {
        Args: { p_cliente_id: string; p_venda_id: string }
        Returns: undefined
      }
      definir_cpf_nota: {
        Args: { p_documento: string; p_venda_id: string }
        Returns: undefined
      }
      definir_observacao_venda: {
        Args: { p_observacao: string; p_venda_id: string }
        Returns: undefined
      }
      definir_senha_usuario: {
        Args: { p_senha: string; p_token?: string; p_usuario_id: string }
        Returns: undefined
      }
      desfazer_baixa: {
        Args: { p_baixa_id: string; p_motivo: string; p_token?: string }
        Returns: undefined
      }
      desfazer_divergencia: {
        Args: { p_divergencia_id: string; p_motivo?: string; p_token?: string }
        Returns: undefined
      }
      desfazer_troca: { Args: { p_troca_id: string }; Returns: undefined }
      disponivel_frente: {
        Args: { p_loja_id: string; p_produto_id: string }
        Returns: number
      }
      donos_agenda: {
        Args: { p_ate: string; p_de: string; p_loja?: string }
        Returns: {
          data: string
          hora: string
          id: string
          loja: string
          responsavel: string
          tipo: string
          titulo: string
        }[]
      }
      donos_equipe: { Args: { p_periodo?: string }; Returns: Json }
      donos_financeiro: {
        Args: { p_loja?: string; p_periodo?: string }
        Returns: Json
      }
      donos_pedido: { Args: { p_pedido_id: string }; Returns: Json }
      donos_pedidos: {
        Args: { p_busca?: string; p_loja?: string; p_situacao?: string }
        Returns: Json
      }
      donos_visao_geral: {
        Args: { p_loja?: string; p_periodo?: string }
        Returns: Json
      }
      eco_colaborador_do_link: {
        Args: { p_link: string; p_loja: string }
        Returns: {
          id: string
          nome: string
        }[]
      }
      email_do_login: { Args: { p_login: string }; Returns: string }
      estoque_contagens: {
        Args: { p_local: string; p_loja_id: string }
        Returns: {
          inativos: number
          repor: number
          todos: number
        }[]
      }
      estoque_desfazer_transferencia: {
        Args: {
          p_item_ids: string[]
          p_motivo: string
          p_token?: string
          p_transferencia_id: string
        }
        Returns: number
      }
      estoque_entrada: {
        Args: {
          p_custo_unitario?: number
          p_local: string
          p_loja_id: string
          p_motivo: string
          p_observacao?: string
          p_produto_id: string
          p_quantidade: number
          p_token?: string
          p_uuid_local?: string
        }
        Returns: string
      }
      estoque_lista: {
        Args: {
          p_busca?: string
          p_filtro?: string
          p_local: string
          p_loja_id: string
        }
        Returns: {
          ativo: boolean
          categoria: string
          codigo: number
          codigo_barras: string
          codigo_formatado: string
          criado_em: string
          custo: number
          descricao: string
          foto_path: string
          id: string
          margem_pct: number
          minimo: number
          preco_venda: number
          quantidade: number
          situacao: string
        }[]
      }
      estoque_reservado: {
        Args: { p_loja_id: string; p_produto_ids?: string[] }
        Returns: {
          disponivel: number
          frente: number
          produto_id: string
          reservado: number
        }[]
      }
      estoque_saida: {
        Args: {
          p_local: string
          p_loja_id: string
          p_motivo: string
          p_observacao?: string
          p_produto_id: string
          p_quantidade: number
          p_token?: string
          p_uuid_local?: string
        }
        Returns: string
      }
      estoque_transferir: {
        Args: {
          p_destino: string
          p_itens: Json
          p_loja_id: string
          p_observacao?: string
          p_origem: string
          p_token?: string
          p_uuid_local?: string
        }
        Returns: string
      }
      excluir_cliente: {
        Args: {
          p_cliente_id: string
          p_descricao?: string
          p_motivo: string
          p_token?: string
        }
        Returns: string
      }
      excluir_evento_agenda: { Args: { p_id: string }; Returns: undefined }
      excluir_fornecedor: { Args: { p_id: string }; Returns: undefined }
      extrato_cliente: { Args: { p_cliente_id: string }; Returns: Json }
      fazer_backup: { Args: { p_token?: string }; Returns: string }
      fechar_caixa: {
        Args: { p_caixa_id: string; p_valores_informados?: Json }
        Returns: Json
      }
      ficha_cliente: { Args: { p_cliente_id: string }; Returns: Json }
      ficha_prazo: { Args: { p_cliente_id: string }; Returns: Json }
      finalizar_venda: {
        Args: {
          p_acrescimo?: number
          p_desconto?: number
          p_pagamentos: Json
          p_prazo?: Json
          p_token_desconto?: string
          p_token_prazo?: string
          p_venda_id: string
        }
        Returns: {
          nfce_id: string
          numero: number
          serie: number
          sobra_credito: number
          tipo: string
          total: number
          troco: number
          venda_id: string
        }[]
      }
      fiscal_autorizar_segredos: {
        Args: { p_acao: string; p_loja_id: string; p_token?: string }
        Returns: undefined
      }
      fiscal_conferir_segredos: {
        Args: { p_acao: string; p_loja_id: string; p_token?: string }
        Returns: Json
      }
      fiscal_gravar_segredos: {
        Args: {
          p_acao?: string
          p_dados: Json
          p_loja_id: string
          p_token?: string
          p_usuario_id?: string
        }
        Returns: undefined
      }
      fiscal_gravar_tabelas_rtc: {
        Args: { p_tabelas: Json; p_versao: Json }
        Returns: Json
      }
      fiscal_preparar_emissao: {
        Args: { p_contingencia?: Json; p_nfce_id: string }
        Returns: Json
      }
      fiscal_preparar_evento: {
        Args: {
          p_justificativa?: string
          p_nfce_id: string
          p_tipo: string
          p_token?: string
        }
        Returns: Json
      }
      fiscal_preparar_inutilizacao: {
        Args: {
          p_justificativa: string
          p_loja_id: string
          p_numero_final: number
          p_numero_inicial: number
          p_serie: number
          p_token?: string
        }
        Returns: Json
      }
      fiscal_registrar_evento: {
        Args: { p_evento_id: string; p_retorno: Json }
        Returns: undefined
      }
      fiscal_registrar_inutilizacao: {
        Args: { p_inutilizacao_id: string; p_retorno: Json }
        Returns: undefined
      }
      fiscal_registrar_tributos: {
        Args: { p_itens: Json; p_nfce_id: string; p_totais?: Json }
        Returns: undefined
      }
      fiscal_segredos_loja: { Args: { p_loja_id: string }; Returns: Json }
      formas_pagamento_caixa: {
        Args: { p_cliente_id?: string; p_loja_id: string }
        Returns: {
          aceita_troco: boolean
          conta_nome: string
          conta_tipo: string
          id: string
          max_parcelas: number
          nome: string
          ordem: number
          permite_parcelar: boolean
          saldo_cliente: number
          tipo: string
        }[]
      }
      gerar_codigo_barras: { Args: never; Returns: string }
      historico_cliente: {
        Args: { p_busca?: string; p_cliente_id: string; p_periodo?: string }
        Returns: Json
      }
      hoje: { Args: never; Returns: string }
      importar_dav_nfce: {
        Args: { p_terminal_id: string; p_venda_id: string }
        Returns: string
      }
      importar_xml_compra: {
        Args: {
          p_destino?: string
          p_itens: Json
          p_loja_id: string
          p_token?: string
          p_vencimento?: string
          p_xml: string
        }
        Returns: string
      }
      inicio_hoje: { Args: { p_loja_id: string }; Returns: Json }
      inutilizar_numeracao: {
        Args: {
          p_justificativa: string
          p_loja_id: string
          p_numero_final: number
          p_numero_inicial: number
          p_serie: number
          p_token?: string
        }
        Returns: string
      }
      itens_para_troca: {
        Args: { p_venda_id: string }
        Returns: {
          descricao: string
          disponivel: number
          ja_devolvida: number
          produto_id: string
          valor_unitario: number
          venda_item_id: string
          vendida: number
        }[]
      }
      lancar_credito_cliente: {
        Args: {
          p_caixa_id: string
          p_cliente_id: string
          p_forma_id: string
          p_observacao?: string
          p_token?: string
          p_uuid_local?: string
          p_valor: number
        }
        Returns: string
      }
      lancar_divergencia: {
        Args: {
          p_caixa_id: string
          p_forma_id: string
          p_motivo: string
          p_observacao?: string
          p_valor_contado: number
        }
        Returns: string
      }
      lancar_item: {
        Args: {
          p_produto_id: string
          p_quantidade?: number
          p_venda_id: string
        }
        Returns: {
          alerta_estoque: string
          disponivel_frente: number
          item_id: string
          minimo_frente: number
          preco_unitario: number
          qtd_itens: number
          total_venda: number
        }[]
      }
      ler_xml_compra: {
        Args: { p_loja_id: string; p_xml: string }
        Returns: Json
      }
      loja_bairros: {
        Args: { p_loja: string }
        Returns: {
          nome: string
          taxa: number
        }[]
      }
      loja_catalogo: {
        Args: {
          p_busca?: string
          p_categoria_id?: string
          p_ids?: string[]
          p_limite?: number
          p_loja: string
        }
        Returns: {
          categoria: string
          categoria_id: string
          codigo: number
          descricao: string
          destaque: boolean
          disponivel: number
          foto_path: string
          id: string
          marca: string
          preco: number
          preco_atacado: number
          promocao_3por2: boolean
          qtd_min_atacado: number
          tamanho: string
          tipo_papel: string
          unidade: string
        }[]
      }
      loja_categorias: {
        Args: { p_loja?: string }
        Returns: {
          id: string
          nome: string
          ordem: number
          produtos: number
        }[]
      }
      loja_colaborador_link: {
        Args: { p_loja: string; p_slug: string }
        Returns: {
          loja: string
          nome: string
          slug: string
        }[]
      }
      loja_criar_pedido: {
        Args: { p_loja: string; p_pedido: Json }
        Returns: {
          codigo: string
          criado_em: string
          desconto_pix: number
          desconto_promocao: number
          itens: Json
          mensagem_whatsapp: string
          pedido_id: string
          subtotal: number
          taxa_entrega: number
          total: number
          whatsapp_loja: string
        }[]
      }
      loja_lojas: {
        Args: never
        Returns: {
          aberta_agora: boolean
          bairro: string
          bairros: Json
          cep: string
          cidade: string
          cnpj: string
          codigo: string
          desconto_pix_pct: number
          descricao_curta: string
          endereco: string
          eta: string
          google_avaliacoes: number
          google_nota: number
          horarios: Json
          mapa_url: string
          nome: string
          nome_fantasia: string
          numero: string
          promo_3por2: boolean
          provisorio: boolean
          razao_social: string
          telefone: string
          uf: string
          whatsapp: string
        }[]
      }
      loja_pedido_por_uuid: {
        Args: { p_uuid_local: string }
        Returns: {
          codigo: string
          criado_em: string
          desconto_pix: number
          desconto_promocao: number
          itens: Json
          mensagem_whatsapp: string
          pedido_id: string
          subtotal: number
          taxa_entrega: number
          total: number
          whatsapp_loja: string
        }[]
      }
      meus_chamados: {
        Args: { p_aba?: string; p_ate?: string; p_de?: string }
        Returns: {
          aberto_por: string
          categoria: string
          concluido_em: string
          concluido_por: string
          criado_em: string
          descricao: string
          eventos: Json
          id: string
          para: string
          resposta: string
          situacao: string
          titulo: string
        }[]
      }
      minha_sessao: { Args: never; Returns: Json }
      nfce_atualizar: {
        Args: {
          p_chave?: string
          p_cstat?: string
          p_danfe_path?: string
          p_dh_emi?: string
          p_dh_recbto?: string
          p_nfce_id: string
          p_protocolo?: string
          p_situacao: string
          p_tp_emis?: number
          p_tributos_aprox?: number
          p_xml_path?: string
          p_xmotivo?: string
        }
        Returns: undefined
      }
      nfce_pendentes: {
        Args: { p_limite?: number }
        Returns: {
          ambiente: number
          atualizado_em: string
          chave: string | null
          criado_em: string
          cstat: string | null
          danfe_path: string | null
          dh_cont: string | null
          dh_emi: string | null
          dh_recbto: string | null
          ibscbs_modo: string | null
          id: string
          loja_id: string
          motivo_contingencia: string | null
          numero: number
          protocolo: string | null
          rtc_versao: string | null
          serie: number
          situacao: string
          tentativas: number
          terminal_id: string | null
          tp_emis: number
          transmitindo_desde: string | null
          tributos_aprox: number | null
          valor_total: number
          venda_id: string
          xml_path: string | null
          xmotivo: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "nfce"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      pagar_comissoes: {
        Args: { p_colaborador_id: string; p_total_esperado?: number; p_uuid_local?: string }
        Returns: number
      }
      pagar_conta: {
        Args: { p_conta_id: string; p_conta_pagar_id: string; p_uuid_local?: string; p_valor?: number }
        Returns: undefined
      }
      parcelas_cliente: {
        Args: { p_cliente_id: string; p_filtro?: string }
        Returns: {
          compra_em: string
          dias_atraso: number
          juros: number
          loja_id: string
          multa: number
          pago: number
          parcela: number
          situacao: string
          titulo_id: string
          total_hoje: number
          total_parcelas: number
          valor: number
          vencimento: string
          venda_cancelada: boolean
          venda_id: string
          venda_numero: number
          venda_tipo: string
        }[]
      }
      permissoes_efetivas: {
        Args: { p_usuario_id?: string }
        Returns: {
          area: string
          chave: string
          descricao: string
          origem: string
          permitido: boolean
          tipo_senha: string
        }[]
      }
      pre_visualizar_cupom: { Args: { p_venda_id: string }; Returns: Json }
      previa_cancelamento: { Args: { p_venda_id: string }; Returns: Json }
      produto_detalhe: {
        Args: { p_loja_id: string; p_produto_id: string }
        Returns: Json
      }
      proxima_nfce: {
        Args: { p_terminal_id: string }
        Returns: {
          numero: number
          serie: number
        }[]
      }
      rastrear_produto: {
        Args: {
          p_antes_seq?: number
          p_ate?: string
          p_de?: string
          p_limite?: number
          p_loja_id: string
          p_produto_id: string
        }
        Returns: {
          criado_em: string
          documento: string
          id: string
          local: string
          motivo: string
          observacao: string
          origem_id: string
          origem_tabela: string
          quantidade: number
          saldo_antes: number
          saldo_depois: number
          seq: number
          tipo: string
          total: number
          usuario: string
        }[]
      }
      recibo: { Args: { p_recibo_id: string }; Returns: Json }
      recibos_cliente: {
        Args: { p_cliente_id: string }
        Returns: {
          baixa_id: string
          criado_em: string
          desfeito: boolean
          desfeito_em: string
          formas: string
          loja_id: string
          numero: number
          parcelas: string
          pode_desfazer: boolean
          recibo_id: string
          substitui_numero: number
          substitui_recibo_id: string
          substituido_por_numero: number
          usuario: string
          valor_pago: number
        }[]
      }
      registrar_acesso: {
        Args: { p_acao?: string; p_tela?: string }
        Returns: undefined
      }
      registrar_devolucao: {
        Args: {
          p_cliente_id?: string
          p_forma_id?: string
          p_forma_reembolso: string
          p_itens: Json
          p_reembolso_esperado?: number
          p_terminal_id?: string
          p_token?: string
          p_uuid_local?: string
          p_venda_id: string
        }
        Returns: Json
      }
      registrar_troca: {
        Args: {
          p_itens: Json
          p_ticket?: string
          p_token?: string
          p_uuid_local?: string
          p_venda_destino_id: string
          p_venda_origem_id: string
        }
        Returns: string
      }
      registrar_venda_offline: {
        Args: { p_venda: Json }
        Returns: {
          duplicada: boolean
          erro: string
          nfce_id: string
          numero: number
          pendente: boolean
          serie: number
          sobra_credito: number
          tipo: string
          total: number
          troco: number
          venda_id: string
        }[]
      }
      relatorio: {
        Args: {
          p_ate: string
          p_codigo: string
          p_de: string
          p_loja_id: string
          p_operador_id?: string
          p_produto_id?: string
        }
        Returns: Json
      }
      resumo_caixa: { Args: { p_caixa_id: string }; Returns: Json }
      salvar_ajustes_loja: {
        Args: { p_dados: Json; p_loja: string }
        Returns: undefined
      }
      salvar_aliquota_sn: {
        Args: {
          p_cbs: number
          p_competencia: string
          p_ibs: number
          p_loja_id: string
          p_token?: string
        }
        Returns: undefined
      }
      salvar_bairro_entrega: {
        Args: {
          p_ativo?: boolean
          p_id: string
          p_loja: string
          p_nome: string
          p_taxa: number
        }
        Returns: string
      }
      salvar_categoria: {
        Args: {
          p_ativa?: boolean
          p_cest_sugerido?: string
          p_cfop_padrao?: string
          p_csosn_padrao?: string
          p_id: string
          p_ncm_sugerido?: string
          p_nome: string
          p_visivel_site?: boolean
        }
        Returns: string
      }
      salvar_cliente: { Args: { p_dados: Json; p_id: string }; Returns: string }
      salvar_colaborador: {
        Args: { p_dados: Json; p_id: string }
        Returns: string
      }
      salvar_config_fiscal: {
        Args: { p_dados: Json; p_loja_id: string; p_token?: string }
        Returns: undefined
      }
      salvar_configuracoes: {
        Args: { p_config: Json; p_loja_id: string; p_token?: string }
        Returns: undefined
      }
      salvar_conta_pagar: {
        Args: { p_dados: Json; p_id: string; p_loja_id: string; p_uuid_local?: string }
        Returns: string
      }
      salvar_dados_publicos_loja: {
        Args: { p_dados: Json; p_loja_id: string; p_token?: string }
        Returns: undefined
      }
      salvar_empresa: {
        Args: { p_dados: Json; p_loja_id: string; p_token?: string }
        Returns: undefined
      }
      salvar_evento_agenda: {
        Args: { p_dados: Json; p_id: string }
        Returns: string
      }
      salvar_forma_pagamento: {
        Args: {
          p_dados: Json
          p_id: string
          p_loja_id: string
          p_token?: string
        }
        Returns: string
      }
      salvar_fornecedor: {
        Args: { p_dados: Json; p_id: string }
        Returns: string
      }
      salvar_integracao: {
        Args: {
          p_configuracao: Json
          p_loja_id: string
          p_tipo: string
          p_token?: string
        }
        Returns: undefined
      }
      salvar_marca: { Args: { p_id: string; p_nome: string }; Returns: string }
      salvar_permissoes_perfil: {
        Args: {
          p_chaves: string[]
          p_limite_desconto?: number
          p_perfil_id: string
          p_token?: string
        }
        Returns: undefined
      }
      salvar_permissoes_usuario: {
        Args: { p_ajustes: Json; p_token?: string; p_usuario_id: string }
        Returns: undefined
      }
      salvar_produto: {
        Args: {
          p_dados: Json
          p_id: string
          p_loja_id?: string
          p_token?: string
        }
        Returns: string
      }
      salvar_regras_etiquetas: {
        Args: { p_dados: Json; p_token?: string }
        Returns: undefined
      }
      salvar_tarefa: {
        Args: {
          p_colaborador_id: string
          p_excluir?: boolean
          p_id: string
          p_texto: string
        }
        Returns: string
      }
      salvar_usuario: {
        Args: {
          p_ativo?: boolean
          p_email?: string
          p_id: string
          p_login: string
          p_loja_id?: string
          p_nome: string
          p_perfil_id: string
          p_terminal_fixo_id?: string
          p_token?: string
        }
        Returns: string
      }
      sangria: {
        Args: {
          p_caixa_id: string
          p_conta_pagar_id?: string
          p_destino?: string
          p_justificativa: string
          p_token?: string
          p_uuid_local?: string
          p_valor: number
        }
        Returns: string
      }
      simular_baixa: {
        Args: {
          p_desconto?: number
          p_dispensar?: boolean
          p_titulo_ids: string[]
          p_valor_pago?: number
        }
        Returns: Json
      }
      suprimento: {
        Args: {
          p_caixa_id: string
          p_justificativa: string
          p_token?: string
          p_uuid_local?: string
          p_valor: number
        }
        Returns: string
      }
      terminal_info: { Args: { p_terminal_id: string }; Returns: Json }
      ticket_troca: {
        Args: { p_venda_id: string }
        Returns: {
          codigo: string
          data_limite: string
          data_venda: string
          itens: Json
          numero: number
        }[]
      }
      transferencias_resumo: {
        Args: { p_ate: string; p_de: string; p_loja_id: string }
        Returns: Json
      }
      tratar_nfce_denegada: {
        Args: { p_motivo: string; p_token?: string; p_venda_id: string }
        Returns: undefined
      }
      usuarios_admin_ligar_conta: {
        Args: { p_auth_id: string; p_email: string; p_usuario_id: string }
        Returns: undefined
      }
      usuarios_admin_preparar: {
        Args: {
          p_acao: string
          p_email?: string
          p_senha?: string
          p_token?: string
          p_usuario_id: string
        }
        Returns: Json
      }
      usuarios_senhas: {
        Args: never
        Returns: {
          tem_conta: boolean
          tem_senha: boolean
          usuario_id: string
        }[]
      }
      venda_detalhe: { Args: { p_venda_id: string }; Returns: Json }
      vendas_abertas: {
        Args: { p_terminal_id: string; p_tipo?: string }
        Returns: {
          aberta_em: string
          cliente_id: string
          cliente_primeiro_nome: string
          credito_troca: number
          id: string
          posicao: number
          qtd_itens: number
          total: number
        }[]
      }
      vendas_emitidas: {
        Args: {
          p_ate?: string
          p_busca?: string
          p_de?: string
          p_filtro?: string
          p_loja_id: string
          p_terminal_id?: string
          p_tipo?: string
        }
        Returns: {
          chave: string
          cliente: string
          desconto: number
          devolvido: boolean
          finalizada_em: string
          id: string
          nfce_situacao: string
          numero: number
          pagamento: string
          serie: number
          situacao: string
          terminal: number
          total: number
          vendedor: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
