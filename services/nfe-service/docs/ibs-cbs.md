# IBS/CBS na NFC-e da Smoke House (FS-07)

Posição em 30/11/2026. Tudo o que está marcado **A confirmar (contador, P2)** depende do contador antes de ir para produção. O código já trata as três situações (sem grupo, regime regular, Simples dentro do DAS) e o banco escolhe qual vale pela data do servidor e pela opção da loja em HOST › Fiscal.

## O que mudou em relação ao plano (`pdv/04-fiscal.md`)

| Plano dizia | Situação hoje | Fonte |
|---|---|---|
| A partir de 04/01/2027 nota do Simples sem `IBSCBS` é rejeitada (cStat 1115) | **Não vale mais.** A data saiu na NT v1.50 e foi riscada na v1.51. Na v1.53 a UB12-10 diz só "implementação em homologação ... CRT 3" e "implementação futura para produção" | NT 2025.002-RTC v1.53, p. 40 |
| Obrigação do Simples em 01/01/2027 | **01/03/2027** para NFC-e (o 01/01/2027 ficou só para NFS-e) | Ato Conjunto RFB/CGIBS nº 7/2026, DOU 13/11/2026 |
| Simples usa o mesmo grupo `gIBSCBS` | Simples "dentro do DAS" usa **`gTribSN`** (alíquota efetiva do DAS), com `cAtivSN` por item; `gIBSCBS` só se o CST exigir | NT 2026.005 v1.00, tabela 2.3 |
| 2026: CBS 0,9% e IBS 0,1% na nota da loja | As alíquotas de teste de 2026 **não se aplicam ao Simples** (LC 214, art. 348, III, c). Na loja, em 2026, a nota sai **sem** o grupo; o modo de teste existe só para exercitar em homologação | LC 214/2025, arts. 343, 346, 348 |
| Validar no `/xml/validate` da calculadora | O validador da calculadora segue a **NT v1.36**: aceita o grupo `gIBSCBS`, mas recusa `cAtivSN` e `gTribSN`. O XML do Simples é validado contra o XSD **PL_010h** | Teste no piloto em 30/11/2026 |

## Modos (bloco `ibscbs.modo` do payload)

| Modo | Quando | Item | Totais | Emitente |
|---|---|---|---|---|
| `nao_informar` | Simples até 28/02/2027 (padrão em produção) | sem `IBSCBS` | sem `IBSCBSTot` | — |
| `regular` + `teste_2026` | Só homologação, para exercitar o grupo e o gabarito da calculadora | `IBSCBS` com `CST`, `cClassTrib`, `gIBSCBS` (pIBSUF 0,10; pIBSMun 0; pCBS 0,90). Sem `cAtivSN` | `vBCIBSCBS`, `gIBS`, `gCBS` | — |
| `simples` | Simples dentro do DAS (decisão P2), a partir de 01/03/2027 | `CST`, `cClassTrib`, `gTribSN` (`gIBSSN`: pIBSSN, vIBSSN; `gCBSSN`: pCBSSN, vCBSSN) e `cAtivSN` = 01 | `vBCIBSCBS` e `gTribSN` (vIBSSN, vCBSSN) | sem `tpRegimeIBSCBS` |
| `regular` (sem `teste_2026`) | Simples que optou pelo regime regular ("por fora", opção no HOST) | `gIBSCBS` com as alíquotas do ano e `cAtivSN` | `gIBS`, `gCBS` | `tpRegimeIBSCBS` = 1 |

Produtos da loja (cigarro 2402, fumo 2403, isqueiro 9613, seda 4813, narguilé): **CST 000 / cClassTrib 000001** (tributação integral). A tabela cClassTrib (IT 2025.002 v1.71, 30/10/2026) não tem redução nem tratamento próprio para tabaco; `ncm-aplicavel` da calculadora confirma 000001 × 24022000 válido.

## Conta

- Base (`vBC`): valor do item − desconto + outras despesas (NFC-e de balcão não tem frete nem seguro). No Simples não há ICMS próprio, PIS nem Cofins destacados para subtrair. A fórmula da UB16-10 está "aguardando orientação normativa" e foi removida das validações pela NT 2026.008.
- `vIBSUF = vBC × pIBSUF / 100`, idem município e CBS (UB35-10, UB54-10, UB67-10); `vIBS = vIBSUF + vIBSMun` (UB54a-10).
- No Simples: `vIBSSN = vBC × pIBSSN / 100` e `vCBSSN = vBC × pCBSSN / 100`, com as alíquotas efetivas do PGDAS-D do mês (o HOST grava por competência).
- Arredondamento: 2 casas, **meio para o par**, cada valor arredondado uma vez e é ele que entra na soma; totais = soma dos itens exibidos; alíquota efetiva com redução arredondada a 4 casas antes de multiplicar. É o comportamento da calculadora 1.7.2/1.7.3 (CHANGELOG: "base 25,00 a 0,9% dá vCBS 0.22"). A NT só fixa a tolerância de ±0,01.
- O banco calcula e grava por item (fonte da verdade); o serviço recalcula e **recusa a nota se der diferente** (`ibscbs.conferir` no payload).

## Imposto Seletivo

O varejista não destaca IS: incidência única no fabricante ou importador (LC 214, arts. 410, 412, I, e 424, I e II, com a redação da LC 227/2026). Na NFC-e todas as regras do grupo `IS` estão como "implementação futura". A calculadora, porém, exige dados de IS para NCM 2402 e responde `vIS 0.00` com **CSTIS 200 / cClassTribIS 200007** ("venda de bem tributado pelo IS em operação anterior"). O serviço **não** envia o grupo `IS` hoje. **A confirmar (contador):** se a UB01-30 passar a exigir o grupo, mandar 200/200007 com vIS 0.

## Calculadoras da Receita

| | Regime regular | Simples Nacional |
|---|---|---|
| Repositório | `ReceitaFederal/calculadora-rtc-regime-regular` | `ReceitaFederal/calculadora-rtc-simples-nacional` |
| Versão para fixar | **1.7.3** (26/11/2026, banco V0074) | **1.0.2** (20/11/2026, banco V0073) |
| Rodar | Java 25, `./mvnw flyway:migrate -Dflyway.configFiles=./flyway/flyway-pro.conf` e `java -Dspring.profiles.active=offline -jar target/api-regime-geral.jar` (porta 8080, base `/api`) | Java 25, porta 8082, base `/api`; banco gerado com a pasta `flyway/` do regime regular |
| Validar XML | `POST /api/calculadora/xml/validate?tipo=nfce&subtipo=nota` (corpo `application/xml`; responde `true` ou 422 com linha e coluna) | não tem |
| Gerar grupo | `POST /api/calculadora/xml/generate?tipo=nfce` | não tem |
| Calcular | `POST /api/calculadora/observabilidade/regime-geral` (erro por item, não derruba a nota) | `POST /api/calculadora/observabilidade/simples-nacional` |
| Dados abertos (job FS-07) | `GET /api/calculadora/dados-abertos/versao`, `/situacoes-tributarias/cbs-ibs?data=`, `/classificacoes-tributarias/cbs-ibs?data=`, `/ncm/vigentes?data=`, `/aliquota-uniao?data=` | `GET /api/calculadora/simples-nacional/atividades?data=` |

Não há imagem Docker oficial: o build (JAR + banco SQLite) é nosso, com a versão presa, e roda só na rede interna (exemplo comentado em `docker-compose.exemplo.yml`). O piloto hospedado (`https://piloto-cbs.tributos.gov.br/servico/calculadora-consumo/api`) não pede autenticação e foi usado **só** para conferir o XML de referência de 2026 com dados fictícios; os dados dele não batem com a lei para dez/2026 (devolve CBS 11,2%), então não serve de norma.

O que foi conferido de verdade em 30/11/2026:
- `tests/fixtures/nfce-regular-2026.xml` e `nfce-simples-2027.xml`: válidos no XSD PL_010h v1.03 (xmllint).
- `nfce-regular-2026.xml`: `true` no `/xml/validate?tipo=nfce&subtipo=nota` do piloto 1.7.3. Com `cAtivSN` o mesmo XML é recusado ("Invalid content ... cAtivSN"), por isso o modo de teste não manda o campo.
- A montagem pela sped-nfe e a assinatura (PHPUnit `MontagemXmlTest`) **não rodaram**: não há PHP nesta máquina. Rodam com `docker build --target teste services/nfe-service`.

## sped-nfe

`PL_010h`, `taggTribSN`, `cAtivSN` e `tpRegimeIBSCBS` entraram no master da sped-nfe em 23/11/2026, depois da última tag (5.2.11, 13/11/2026). O `composer.json` prende o commit `bc862a89`; trocar pela 5.2.12 quando sair e rodar os testes.

## A confirmar

1. **(contador, P2)** Confirmar que a loja segue no Simples dentro do DAS em 2027 (prazo de desistência da opção era 30/11/2026) e quem informa as alíquotas efetivas do PGDAS-D por mês.
2. **(contador)** CST 000 tem `ind_gIBSCBS = 1` (UB13-30, rejeição 1022), mas a NT 2026.005 manda não informar `gIBSCBS` no Simples dentro do DAS. O padrão segue a NT 2026.005; a chave `simples_com_gibscbs` liga o grupo se a homologação de PE ou BA exigir.
3. **(contador)** `vBCIBSCBS` é obrigatório nos totais; com só `gTribSN` a NT não diz o que somar. Usamos a soma das bases dos itens (como a calculadora do Simples).
4. CBS de 2027 no regime regular: falta a resolução do Senado (TCU calculou 11,3%; −0,1 ponto dá 11,2%). Só importa se a loja optar pelo "por fora".
5. Se `vIBSSN`/`vCBSSN` entram no `vItem` (VB01-10 em implementação futura).
6. Data em que a SEFAZ passa a rejeitar (UB12-10) para CRT 1: acompanhar a NT 2025.002 v1.54 ou posterior.
7. Datas e detalhes próprios da SEFAZ-PE e da SEFAZ-BA em homologação.

## Fontes

- NT 2025.002-RTC v1.53 (30/10/2026): Portal da NF-e, `exibirArquivo.aspx?conteudo=BMcHSMEoepU%3D` (lista: `listaConteudo.aspx?tipoConteudo=04BIflQt1aY%3D`; o portal exige cookie, ver `erp-reforma-ibs-cbs` no erp-system para baixar com curl).
- NT 2026.005 v1.00 (30/10/2026), Simples Nacional: `conteudo=HInG7WD5Sj8%3D`.
- NT 2026.008 v1.01 (valor líquido; remove a UB16-10).
- Pacote de schemas PL_010h v1.03 (13/11/2026): `conteudo=YhWikFoTxUo%3D`.
- Tabela cClassTrib IT 2025.002 v1.71 (30/10/2026): `conteudo=Lt6DZCZap0g%3D`; alíquotas da CBS IT 2026.002 v1.00: `conteudo=LRksVAMl7nQ%3D`.
- Ato Conjunto RFB/CGIBS nº 4/2026: https://www.in.gov.br/web/dou/-/ato-conjunto-rfb/cgibs-n-4-de-30-de-julho-de-2026-722697172
- Ato Conjunto RFB/CGIBS nº 7/2026: https://www.in.gov.br/en/web/dou/-/ato-conjunto-rfb/cgibs-n-7-de-11-de-novembro-de-2026-744148934
- LC 214/2025 (com a LC 227/2026): https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm
- MP 1.399/2026 (alíquotas do IS, efeitos a partir de 02/02/2027): https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/mpv/mpv1399.htm
- TCU, alíquota de referência 11,3% (28/10/2026): https://portal.tcu.gov.br/imprensa/noticias/tcu-calcula-aliquota-de-referencia-de-113-para-novo-tributo-sobre-consumo
- Calculadoras: https://github.com/ReceitaFederal/calculadora-rtc-regime-regular (CHANGELOG 1.7.2 e 1.7.3) e https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional
- sped-nfe: https://github.com/nfephp-org/sped-nfe (docs/MakePL010.md; commit bc862a89 "ajustes gTribSN do item")
