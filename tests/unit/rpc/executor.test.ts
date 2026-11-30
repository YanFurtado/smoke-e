import { describe, expect, test } from 'vitest'
import {
  avaliar,
  interpretarTap,
  lerRequisitos,
  montarRoteiro,
  requisitoValido,
  traduzirLinhas,
  usaPgtap,
  verificarArquivo,
} from '../../rpc/executar'

describe('executor de RPC: arquivos recusados antes de ir ao banco', () => {
  test.each([
    ['commit;', 'commit'],
    ['select 1;\nCOMMIT;', 'commit'],
    ['begin;', 'begin'],
    ['start transaction;', 'start transaction'],
    ['end;', 'end'],
    ['rollback;', 'rollback'],
    ['abort;', 'abort'],
    ['prepare transaction \'x\';', 'prepare transaction'],
    ['select 1 \\gset\ncommit;', 'commit depois de \\gset'],
  ])('QA-01 · executor recusa controle de transação: %j (%s)', (sql) => {
    expect(verificarArquivo(sql)).not.toEqual([])
  })

  test.each([
    ['\\c outro_banco', 'conectar em outro banco'],
    ['\\i outro.sql', 'incluir arquivo'],
    ['\\! rm -rf /', 'shell'],
    ["select 'commit;' \\gexec", 'gexec'],
    ["select dblink_exec('dbname=postgres', 'insert into t values (1)');", 'dblink'],
  ])('QA-01 · executor recusa saída da transação: %j (%s)', (sql) => {
    expect(verificarArquivo(sql)).not.toEqual([])
  })

  test('QA-01 · executor recusa arquivo com $$ sem fechar', () => {
    expect(verificarArquivo('do $$ begin perform 1; end;')[0]).toMatch(/sem fechar/)
  })
})

describe('executor de RPC: arquivos aceitos', () => {
  test.each([
    ['do $$ begin assert 1 = 1; end $$;', 'begin/end dentro de do $$'],
    ["do $corpo$ begin raise notice 'commit'; end $corpo$;", 'tag de dollar com nome'],
    ['savepoint a;\nselect 1;\nrollback to savepoint a;\nrelease savepoint a;', 'savepoint'],
    ["select 'begin; commit;';", 'palavras dentro de string'],
    ['-- commit;\n/* rollback; /* aninhado */ end; */ select 1;', 'palavras em comentário'],
    ["select E'it\\'s; commit';", 'string E com barra'],
    ["set local app.agora = '2026-12-01 23:59:00-03';", 'set local'],
    ['create function pg_temp.f() returns int language sql begin atomic select 1; end;', 'begin atomic'],
    ["\\echo 'oi'\nselect 1 as x \\gset", 'meta permitidos'],
    ['select $1::int;', 'parâmetro $1 não é dollar quote'],
  ])('QA-01 · executor aceita: %s', (sql) => {
    expect(verificarArquivo(sql)).toEqual([])
  })
})

describe('executor de RPC: requisitos', () => {
  test('QA-01 · lê "-- requer:" com assinatura que tem vírgula', () => {
    const sql = '-- requer: public.agora(), public.finalizar_venda(uuid, jsonb)\n-- requer: public.vendas\nselect 1;'
    expect(lerRequisitos(sql)).toEqual(['public.agora()', 'public.finalizar_venda(uuid, jsonb)', 'public.vendas'])
  })

  test('QA-01 · requisito com caractere estranho é recusado', () => {
    expect(requisitoValido('public.agora()')).toBe(true)
    expect(requisitoValido('public.f(uuid, text[])')).toBe(true)
    expect(requisitoValido("public.agora(); drop table x; --")).toBe(false)
  })
})

describe('executor de RPC: roteiro e leitura do resultado', () => {
  test('QA-01 · roteiro abre transação, roda o arquivo e termina em rollback', () => {
    const { texto, deslocamento } = montarRoteiro('select plan(1);\nselect ok(true);')
    const linhas = texto.split('\n')
    expect(linhas).toContain('begin;')
    expect(linhas.at(-2)).toBe('rollback;')
    expect(linhas[deslocamento]).toBe('select plan(1);')
    expect(texto).toMatch(/create extension if not exists pgtap/)
    expect(usaPgtap('do $$ begin assert true; end $$;')).toBe(false)
  })

  test('QA-01 · erro do psql aponta a linha do arquivo de teste', () => {
    const saida = traduzirLinhas('psql:<stdin>:15: ERROR:  x\npsql:<stdin>:2: ERROR: y', 'tests/rpc/a.sql', 10)
    expect(saida).toBe('tests/rpc/a.sql:5: ERROR:  x\n(preparação do executor): ERROR: y')
  })

  test('QA-01 · TAP com falha, pulo e diagnóstico', () => {
    const r = interpretarTap(
      [
        '1..3',
        'ok 1 - BD-04 · primeiro',
        'not ok 2 - BD-04 · segundo',
        '# Failed test 2: "BD-04 · segundo"',
        '#         have: 2',
        'ok 3 # SKIP sem dados',
      ].join('\n'),
    )
    expect(r.plano).toBe(3)
    expect(r.testes.map((t) => t.situacao)).toEqual(['passou', 'falhou', 'nao_testavel'])
    expect(r.testes[1].nome).toBe('BD-04 · segundo')
    expect(r.testes[1].detalhe).toHaveLength(2)
  })

  test('QA-01 · plano maior que os testes rodados reprova o arquivo', () => {
    const r = avaliar('a.sql', 'select plan(3);', 0, '1..3\nok 1 - a\nok 2 - b\n#qa-fim', '')
    expect(r.situacao).toBe('falhou')
  })

  test('QA-01 · arquivo sem pgTAP passa se o psql terminou sem erro', () => {
    const sql = '-- BD-05 · fechar_caixa recusa com venda aberta\ndo $$ begin assert true; end $$;'
    expect(avaliar('a.sql', sql, 0, '#qa-inicio\n#qa-fim', '').situacao).toBe('passou')
    const falha = avaliar('a.sql', sql, 3, '#qa-inicio', 'a.sql:2: ERROR: assertion failed')
    expect(falha.situacao).toBe('falhou')
    expect(falha.testes[0].nome).toBe('BD-05 · fechar_caixa recusa com venda aberta')
  })

  test('QA-01 · arquivo que não chega ao fim reprova mesmo com código 0', () => {
    expect(avaliar('a.sql', 'select plan(1);', 0, '1..1\nok 1 - a', '').situacao).toBe('falhou')
  })
})
