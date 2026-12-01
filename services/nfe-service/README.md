# nfe-service · NFC-e da Smoke House

Serviço interno (PHP 8.3 + nfephp-org/sped-nfe) que monta, assina e transmite a NFC-e modelo 65 das lojas PNZ (PE) e LEM (BA). Adaptado do `services/nfe-service` do erp-system (outro cliente, só leitura), mantendo só o que a loja usa.

- Roda **só na rede interna do Docker** da VPS, sem porta publicada. Quem chama são as Edge Functions `supabase/functions/fiscal-*`, com `Authorization: Bearer $NFE_SERVICE_TOKEN`.
- **Sem estado**: não grava nada em disco. XML, DANFE e situação ficam no Storage e no banco (a Edge Function grava).
- **Transmissão desligada por padrão** (`NFE_TRANSMISSAO=desligada`). Homologação só com `homologacao`; produção só com `producao`, por pedido explícito depois de o contador aprovar o roteiro fiscal.
- Certificado e CSC nunca em log, nunca no navegador do caixa. A senha do certificado e o CSC chegam **cifrados** (XChaCha20-Poly1305 com a chave `NFE_CERT_CHAVE`, gerada na instalação); só este contêiner decifra.

O que mudou em relação ao erp-system: série por terminal (P8), ICMS-ST de tabaco (CSOSN 500 com ST retido, parametrizado por produto, P5 provisória), Lei 12.741, um `detPag` por forma com troco e cartão, grupo IBS/CBS no PL_010h (com o `gTribSN` do Simples), contingência offline gerando o XML na hora (tpEmis 9 com `dhCont`), cancelamento por substituição (110112), consulta por chave, guarda de ambiente, senha e CSC cifrados (a chave padrão gravada no código do erp-system não existe aqui) e conta de dinheiro em decimal exato.

IBS/CBS, fontes e pendências: [docs/ibs-cbs.md](docs/ibs-cbs.md).

## Rodar e testar

Não há PHP nem Docker na máquina dos devs. Os testes rodam no build:

```sh
docker build --target teste services/nfe-service     # PHPUnit (cálculo, cofre, montagem e assinatura do XML)
docker build -t smokehouse/nfe-service services/nfe-service
scripts/validar-fixtures.sh <pasta do PL_010h>      # só xmllint: XML de referência contra o XSD
```

No primeiro build, gere e versione o `composer.lock` (`docker run --rm -v "$PWD":/app -w /app composer:2 update --no-install`).

Variáveis: [.env.example](.env.example). Exemplo de serviço (não aplicado): [docker-compose.exemplo.yml](docker-compose.exemplo.yml).

## Primeira subida (o PHP não roda fora do contêiner)

Este código foi escrito sem PHP instalado na máquina de desenvolvimento: nenhum `php -l` nem PHPUnit rodou ainda. Antes de ligar a transmissão:

```bash
# 1) sintaxe (php -l em todo src, public e tests) + PHPUnit, tudo no build do alvo "teste"
docker build --target teste -t smokehouse/nfe-service:teste services/nfe-service
# 2) só se o 1 passar: a imagem de verdade
docker build -t smokehouse/nfe-service services/nfe-service
```

Se o passo 1 falhar, o erro vem com arquivo e linha. Os testes que mais dependem de suposições sobre a sped-nfe, a conferir primeiro: `tests/AutorizarRespostaTest.php` (usa `createMock(Tools::class)` e respostas XML escritas à mão), `tests/ReemissaoDuplicidadeTest.php` (cNF reaproveitado) e o `Complements::toAuthorize` com a resposta da consulta (`retConsSitNFe`). O roteiro de homologação fica em [docs/](docs/).

## Rotas

Todas `POST` com JSON, exceto `GET /healthz`. Erros: `401` sem token, `404` rota, `422 {erro, erros: [..]}` dados recusados (a lista inteira, para o HOST mostrar de uma vez), `500 {erro, id}` falha interna sem detalhe.

| Rota | Faz | Transmite |
|---|---|---|
| `/v1/nfce/montar` | Confere, calcula e monta o XML. Com `certificado`, também assina e valida no XSD (QR Code incluso). Para testes e pré-visualização | Não |
| `/v1/nfce/emitir` | Monta, assina e transmite (autorização síncrona). Com `nota.contingencia`, devolve o XML tpEmis 9 assinado e o DANFE sem transmitir | Sim (guarda) |
| `/v1/nfce/transmitir` | Segunda etapa da emissão: transmite o XML que `/v1/nfce/montar` (com `para_transmitir: true`) assinou e a Edge Function já guardou. Corpo: `{loja, ambiente, emitente, xml_assinado_base64, certificado, csc?}`. Mesma resposta do `emitir` (sem os itens e o IBS/CBS, que vieram da etapa 1) | Sim (guarda) |
| `/v1/nfce/consultar` | Situação pela chave. Com `xmls_assinados_base64` (todos os XMLs que a loja guardou nas tentativas) e a nota autorizada, devolve também o procNFe (`xml_base64`), o DANFE e o `dh_emi` do XML que casou: é como se recupera nota autorizada cuja resposta se perdeu. Nota cancelada: devolve o procEventoNFe do cancelamento (`xml_evento_base64`) e o protocolo do evento | Sim (guarda) |
| `/v1/nfce/cancelar` | Evento 110111, ou 110112 com `chave_substituta` | Sim (guarda) |
| `/v1/nfce/inutilizar` | Inutiliza faixa da série | Sim (guarda) |
| `/v1/sefaz/status` | Status do serviço da SEFAZ | Sim (guarda) |
| `/v1/segredos/cifrar` | `{loja, proposito: certificado_senha \| csc, valor}` → `{cifrado}` (HOST › Fiscal) | Não |
| `/v1/certificado/validar` | Abre o A1 e devolve titular, CNPJ e validade | Não |
| `/v1/danfe` | `{xml_base64}` → DANFE NFC-e 80 mm em PDF | Não |

### Corpo de `montar` e `emitir`

Montado pelo banco (RPC proposta em `pdv/pedidos-banco/fiscal-0800.sql`). Dinheiro e alíquota em texto com ponto (`"12.50"`); números também são aceitos.

```jsonc
{
  "ambiente": 2,                      // 1 produção, 2 homologação
  "loja": "PNZ",
  "emitente": { "cnpj": "...", "razao": "...", "fantasia": "...", "ie": "...", "crt": 1, "uf": "PE",
                "endereco": { "logradouro": "", "numero": "", "bairro": "", "codigo_municipio": "2611101", "municipio": "", "cep": "", "fone": "" } },
  "nota": { "serie": 1, "numero": 123,                   // série do terminal (1 = Terminal 01, 2 = Terminal 02)
            "dh_emi": "2026-11-30T10:00:00-03:00",       // hora do servidor (agora() do banco)
            "cnf": "12345678",                           // opcional: reemissão do mesmo número reusa o cNF da chave anterior (posições 36 a 43)
            "natureza": "VENDA AO CONSUMIDOR",
            "contingencia": null,                        // ou { "desde": "<dhCont>", "motivo": "15 a 256 caracteres" }
            "informacoes_complementares": "Venda 123 - Terminal 01" },
  "consumidor": null,                 // ou { "cpf_cnpj": "...", "nome": "..." } (CPF na nota)
  "ibscbs": { "modo": "nao_informar" | "regular" | "simples",
              "teste_2026": false,
              "aliquotas": { "ibs_uf": "0.10", "ibs_mun": "0.00", "cbs": "0.90" },   // regular
              "simples": { "p_ibs": "...", "p_cbs": "..." },                           // simples (PGDAS-D)
              "simples_com_gibscbs": false, "cativsn": "01", "versao_tabelas": "V0074" },
  "icms_exigir_st_retido": false,     // regra da UF/loja: exigir vBCSTRet, pST e vICMSSTRet no CSOSN 500
  "ibpt_fonte": "26.2.A",
  "itens": [{
    "codigo": "000123", "ean": "7891234567895", "descricao": "...", "ncm": "24022000", "cest": "0400100",
    "cfop": "5405", "unidade": "UN", "quantidade": "1", "valor_unitario": "12.50", "desconto": "0.00", "outros": "0.00",
    "icms": { "origem": 0, "csosn": "500", "st_retido": { "vBCSTRet": "11.00", "pST": "20.50", "vICMSSTRet": "2.26" } },
    "pis_cofins": { "cst": "49" },
    "ibscbs": { "cst": "000", "cclasstrib": "000001", "conferir": { "vBC": "12.50", "vCBS": "0.11" } },
    "ibpt": { "federal": "10.00", "estadual": "25.00", "municipal": "0.00" }
  }],
  "pagamentos": [{ "tpag": "17", "valor": "10.00", "cartao": { "tp_integra": 2, "cnpj_credenciadora": "", "bandeira": "", "autorizacao": "" } },
                 { "tpag": "01", "valor": "10.00" }],
  "troco": "0.50",
  "certificado": { "origem": "requisicao", "pfx_base64": "...", "senha_cifrada": "v1:..." },   // ou { "origem": "local" }
  "csc": { "id": "000001", "cifrado": "v1:..." }
}
```

Resposta (200):

```jsonc
{ "situacao": "montada" | "assinada" | "autorizada" | "rejeitada" | "denegada" | "contingencia" | "sem_resposta" | "ja_autorizada",
  "chave": "44 dígitos", "numero": 123, "serie": 1, "tp_emis": 1, "valor_total": "19.50",
  "cstat": "100", "motivo": "...", "protocolo": "...", "data_autorizacao": "...",
  "xml_base64": "...",              // autorizado (com protNFe), assinado ou só montado
  "xml_assinado_base64": "...",     // rejeitada / sem_resposta: o XML que foi enviado
  "danfe_pdf_base64": "...",
  "ibscbs": { "vBCIBSCBS": "19.50", "vIBS": "0.02", "vCBS": "0.17", "vIBSSN": "0.00", "vCBSSN": "0.00", ... },
  "tributos_aprox": { "federal": "1.95", "estadual": "4.38", "municipal": "0.00", "total": "6.33" },
  "itens": [{ "n_item": 1, "codigo": "000123", "base": "12.50", "ibscbs": {...}, "tributos_aprox": {...} }],
  "avisos": ["item 3: NCM 24022000 costuma ter ST ..."] }
```

Quando a resposta vira `rejeitada` e quando não (revisão do N07): `rejeitada` só se a SEFAZ devolveu o protocolo da nota (`protNFe`) com um cStat de rejeição. Lote sem protocolo da nota (103 recebido, 105 em processamento, 106 não localizado, serviço parado, falha do lote), resposta que não deu para ler e qualquer exceção depois de transmitir voltam **200 `sem_resposta`**, com a chave e o `xml_assinado_base64`, nunca 422 nem 500: a nota pode estar autorizada, e a Edge Function só a recupera (consulta e procNFe) se receber a chave e o XML. Erros que ainda são 422 são os de antes de transmitir (dados, certificado, schema, transmissão desligada).

Duplicidade (cStat 204 e 539): a SEFAZ já tem uma nota com este número, que pode estar autorizada. O serviço consulta a chave que a SEFAZ conhece (no 539 ela vem no xMotivo, `[chNFe:...]`, e é a da tentativa anterior). Autorizada e com o mesmo XML: `autorizada`. Autorizada com outro XML (outra chave ou outro digest): `ja_autorizada`, com `chave_autorizada` e `protocolo`; o XML que vale é o assinado na tentativa anterior, que a Edge Function guarda e devolve em `/v1/nfce/consultar`. Qualquer outra resposta da consulta (não encontrada, cancelada, denegada, outra, sem resposta) e 539 sem chave: `sem_resposta` com `duplicidade: {chave, situacao, cstat, motivo}`, nunca `rejeitada`, para ninguém abandonar a venda e inutilizar um número autorizado. Cancelamento com cStat 573 (duplicidade de evento) consulta a chave: se a SEFAZ diz cancelada, volta `cancelada: true` com `ja_cancelada: true`.

`sem_resposta` não vira contingência sozinho: quem decide é o caixa/banco (FS-06), que chama `emitir` de novo com `nota.contingencia`.

### Regras de cadastro conferidas (FS-04, P5 provisória)

- CSOSN aceitos: 102, 103, 300, 400, 500, 900 (201/202/203 são de quem retém ST; a loja é substituída).
- CSOSN 500 exige CFOP 5405 e CEST; CFOP 5405 com outro CSOSN é recusado.
- NCM 2402/2403 sem CEST é recusado; NCM de tabaco sem CSOSN 500 só gera aviso (o contador decide produto a produto).
- Sugestão P5 para o cadastro: `Icms::padraoP5()` (2402/2403 → 500/5405/CEST; resto → 102/5102).

### Forma de pagamento → tPag (o banco traduz)

| `formas_pagamento.tipo` | tPag | Observação |
|---|---|---|
| dinheiro | 01 | troco em `vTroco` |
| credito | 03 | `card` (tpIntegra 1 com TEF, 2 POS) |
| debito | 04 | `card` |
| pix | 17 | `card` com tpIntegra 2 (NT 2025.001, senão rejeição 391) |
| credito_cliente | 05 | crédito loja |
| prazo | 05 | **a confirmar (contador)**: crédito loja |
| vale | 12 | vale presente |
| outro | 99 | exige descrição (`descricao`) |
