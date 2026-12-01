<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Nfce;

use DateTimeImmutable;
use DateTimeZone;
use NFePHP\NFe\Make;
use SmokeHouse\Fiscal\Config;
use SmokeHouse\Fiscal\Decimal;
use SmokeHouse\Fiscal\ErroValidacao;
use SmokeHouse\Fiscal\Tributos\IbsCbs;
use SmokeHouse\Fiscal\Tributos\Icms;
use SmokeHouse\Fiscal\Tributos\Lei12741;
use stdClass;

/**
 * Monta o XML (ainda sem assinatura) da NFC-e modelo 65 da Smoke House.
 *
 * Adaptado do nfe-service do erp-system (buildXml), só com o que a loja usa: venda presencial ao
 * consumidor final, operação interna, Simples Nacional. Mudanças: série por terminal (P8), ICMS-ST
 * de tabaco (CSOSN 500 com ST retido), Lei 12.741, um detPag por forma com troco e cartão, grupo
 * IBS/CBS (PL_010h, com o gTribSN do Simples) e contingência offline (tpEmis 9).
 */
final class MontadorNfce
{
    /** Pacote de schemas com a NT 2025.002 v1.53 e a NT 2026.005 (gTribSN, cAtivSN, tpRegimeIBSCBS). */
    public const SCHEMA = 'PL_010h';

    private const FUSO_POR_UF = ['PE' => 'America/Recife', 'BA' => 'America/Bahia'];

    public function __construct(private readonly Config $config)
    {
    }

    /**
     * @param array<string,mixed> $p saída de Payload::validar()
     * @return array{xml:string, chave:string, vNF:string, ibscbs:?array<string,mixed>, tributos_aprox:?array<string,string>, itens:list<array<string,mixed>>, avisos:list<string>}
     */
    public function montar(array $p): array
    {
        $erros = [];
        $avisos = [];
        $emit = $p['emitente'];
        $regra = $p['ibscbs'];
        $simplesNacional = in_array($emit['crt'], [1, 2], true);

        if ($emit['crt'] !== 1) {
            // O serviço monta só ICMSSN (Simples). Regime normal pede CST de ICMS e PIS/Cofins com alíquota.
            $erros[] = 'emitente.crt: a loja emite como Simples Nacional (CRT 1); outros regimes não estão implementados';
        }
        if ($regra['modo'] === IbsCbs::SIMPLES && !$simplesNacional) {
            $erros[] = 'ibscbs.modo simples (gTribSN) só vale para emitente do Simples Nacional';
        }

        // Conferências antes de tocar na lib: a lista volta inteira para o HOST.
        $calc = [];
        $tribs = [];
        foreach ($p['itens'] as $i => $item) {
            $n = $i + 1;
            array_push($erros, ...Icms::validar($item, $n, $p['icms_exigir_st_retido']));
            array_push($avisos, ...Icms::avisos($item, $n));
            $c = null;
            try {
                $c = IbsCbs::calcularItem($item['base'], $item['ibscbs'], $regra);
            } catch (ErroValidacao $x) {
                foreach ($x->erros as $m) {
                    $erros[] = "item $n ({$item['descricao']}): $m";
                }
            }
            if (is_array($item['ibscbs']['conferir'] ?? null)) {
                array_push($erros, ...IbsCbs::conferir($c, $item['ibscbs']['conferir'], $n));
            }
            $calc[] = $c;
            $tribs[] = Lei12741::item($item['base'], $item['ibpt']);
        }
        $totIbs = IbsCbs::totais($calc);
        $totTrib = Lei12741::totais($tribs);
        $pag = Pagamentos::montar($p['pagamentos'], $p['troco'], $p['vNF']);
        array_push($erros, ...$pag['erros']);
        if ($erros) {
            throw new ErroValidacao($erros);
        }

        $amb = $p['ambiente'];
        $nota = $p['nota'];
        $fuso = new DateTimeZone(self::FUSO_POR_UF[$emit['uf']] ?? 'America/Recife');
        // Hora do servidor: o banco manda dh_emi (agora() do Postgres); sem ela, o relógio deste
        // contêiner no fuso da UF. Nunca a hora do computador do caixa.
        $dhEmi = $nota['dh_emi'] ?? (new DateTimeImmutable('now', $fuso))->format('Y-m-d\TH:i:sP');

        $make = new Make(self::SCHEMA);
        $make->setOnlyAscii(false);
        $make->setCheckGtin(false);

        $std = new stdClass();
        $std->versao = '4.00';
        $make->taginfNFe($std);

        // ide --------------------------------------------------------------------------
        $ide = new stdClass();
        $ide->cUF = Payload::CUF[$emit['uf']];
        // Nota nova: a lib sorteia 8 dígitos válidos. Reemissão do mesmo número: o cNF da chave anterior (a chave não pode
        // mudar a cada tentativa: a SEFAZ responde 539 e a nota pode já estar autorizada com a chave anterior).
        $ide->cNF = $nota['cnf'];
        $ide->natOp = mb_substr($nota['natureza'], 0, 60);
        $ide->mod = 65;
        $ide->serie = $nota['serie'];
        $ide->nNF = $nota['numero'];
        $ide->dhEmi = $dhEmi;
        $ide->tpNF = 1;
        $ide->idDest = 1;                                      // NFC-e: sempre operação interna
        $ide->cMunFG = (int) $emit['endereco']['codigo_municipio'];
        $ide->tpImp = 4;                                       // DANFE NFC-e
        $ide->tpEmis = $nota['contingencia'] !== null ? 9 : 1; // 9 = contingência offline (FS-06)
        if ($nota['contingencia'] !== null) {
            $ide->dhCont = $nota['contingencia']['desde'];
            $ide->xJust = mb_substr($nota['contingencia']['motivo'], 0, 256);
        }
        $ide->tpAmb = $amb;
        $ide->finNFe = 1;
        $ide->indFinal = 1;
        $ide->indPres = 1;                                     // presencial, no balcão
        $ide->procEmi = 0;
        $ide->verProc = $this->config->verProc;
        $make->tagide($ide);

        // emit ------------------------------------------------------------------------
        $e = new stdClass();
        $e->xNome = mb_substr($emit['razao'], 0, 60);
        $e->xFant = $emit['fantasia'] !== null ? mb_substr($emit['fantasia'], 0, 60) : null;
        $e->IE = $emit['ie'];
        $e->CRT = $emit['crt'];
        $e->CNPJ = $emit['cnpj'];
        // NT 2026.005, C21a: "1" só para o Simples que optou pelo regime regular do IBS/CBS (P2 "por fora").
        // No teste de 2026 (CBS 0,9 / IBS 0,1, só em homologação) o banco manda ibscbs.teste_2026 e a tag não vai.
        if ($simplesNacional && $regra['modo'] === IbsCbs::REGULAR && !$regra['teste_2026']) {
            $e->tpRegimeIBSCBS = 1;
        }
        $make->tagEmit($e);

        $en = $emit['endereco'];
        $ee = new stdClass();
        $ee->xLgr = mb_substr($en['logradouro'], 0, 60);
        $ee->nro = mb_substr($en['numero'], 0, 60);
        $ee->xCpl = $en['complemento'] !== null ? mb_substr($en['complemento'], 0, 60) : null;
        $ee->xBairro = mb_substr($en['bairro'], 0, 60);
        $ee->cMun = (int) $en['codigo_municipio'];
        $ee->xMun = mb_substr($en['municipio'], 0, 60);
        $ee->UF = $emit['uf'];
        $ee->CEP = $en['cep'];
        $ee->cPais = 1058;
        $ee->xPais = 'BRASIL';
        $ee->fone = $en['fone'];
        $make->tagenderEmit($ee);

        // dest: opcional na NFC-e (CPF na nota) ----------------------------------------------
        if ($p['consumidor'] !== null) {
            $d = new stdClass();
            $d->xNome = $amb === 2
                ? 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL'
                : $p['consumidor']['nome'];
            if (strlen($p['consumidor']['cpf_cnpj']) === 14) {
                $d->CNPJ = $p['consumidor']['cpf_cnpj'];
            } else {
                $d->CPF = $p['consumidor']['cpf_cnpj'];
            }
            $d->indIEDest = 9; // não contribuinte
            $make->tagdest($d);
        }

        // itens ----------------------------------------------------------------------------
        $vProdTot = '0';
        $vDescTot = '0';
        $vOutroTot = '0';
        $saidaItens = [];
        foreach ($p['itens'] as $i => $item) {
            $n = $i + 1;
            $pr = new stdClass();
            $pr->item = $n;
            $pr->cProd = $item['codigo'];
            $pr->cEAN = $item['ean'] ?? 'SEM GTIN';
            $pr->xProd = $amb === 2 && $n === 1
                ? 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL'
                : mb_substr($item['descricao'], 0, 120);
            $pr->NCM = $item['ncm'];
            $pr->CEST = $item['cest'];
            $pr->CFOP = $item['cfop'];
            $pr->uCom = $item['unidade'];
            $pr->qCom = Decimal::formatar($item['quantidade'], 4);
            $pr->vUnCom = Decimal::formatar($item['valor_unitario'], 10);
            $pr->vProd = $item['vProd'];
            $pr->cEANTrib = $pr->cEAN;
            $pr->uTrib = $item['unidade'];
            $pr->qTrib = $pr->qCom;
            $pr->vUnTrib = $pr->vUnCom;
            if (!Decimal::ehZero($item['vDesc'])) {
                $pr->vDesc = $item['vDesc'];
            }
            if (!Decimal::ehZero($item['vOutro'])) {
                $pr->vOutro = $item['vOutro'];
            }
            $pr->indTot = 1;
            // NT 2026.005, I17d: atividade do Simples por item, quando a nota leva IBS/CBS. Fica fora no
            // teste de 2026: o validador da calculadora (NT v1.36) ainda recusa o campo, e ele é opcional.
            if ($simplesNacional && $regra['modo'] !== IbsCbs::NAO_INFORMAR && !$regra['teste_2026']) {
                $pr->cAtivSN = $regra['cativsn'];
            }
            $make->tagprod($pr);

            $imp = new stdClass();
            $imp->item = $n;
            if ($tribs[$i] !== null && !Decimal::ehZero($tribs[$i]['total'])) {
                $imp->vTotTrib = $tribs[$i]['total'];
            }
            $make->tagimposto($imp);

            $make->tagICMSSN(Icms::std($item, $n));

            // Simples, sem destaque: PIS e Cofins "outras operações" com base e valor zerados.
            foreach (['PIS', 'COFINS'] as $tag) {
                $s = new stdClass();
                $s->item = $n;
                $s->CST = $item['pis_cofins_cst'];
                if (in_array($s->CST, ['49', '99'], true)) {
                    $s->vBC = '0.00';
                    $s->{"p$tag"} = '0.0000';
                    $s->{"v$tag"} = '0.00';
                }
                $make->{"tag$tag"}($s);
            }

            $c = $calc[$i];
            if ($c !== null) {
                $ib = new stdClass();
                $ib->item = $n;
                $ib->CST = $c['CST'];
                $ib->cClassTrib = $c['cClassTrib'];
                if ($c['gIBSCBS'] !== null) {
                    $g = $c['gIBSCBS'];
                    $ib->vBC = $g['vBC'];
                    $ib->gIBSUF_pIBSUF = $g['pIBSUF'];
                    $ib->gIBSUF_vIBSUF = $g['vIBSUF'];
                    $ib->gIBSMun_pIBSMun = $g['pIBSMun'];
                    $ib->gIBSMun_vIBSMun = $g['vIBSMun'];
                    $ib->vIBS = $g['vIBS'];
                    $ib->gCBS_pCBS = $g['pCBS'];
                    $ib->gCBS_vCBS = $g['vCBS'];
                    foreach (['uf' => 'gIBSUF', 'mun' => 'gIBSMun', 'cbs' => 'gCBS'] as $k => $prefixo) {
                        if (isset($g["pRedAliq_$k"])) {
                            $ib->{"{$prefixo}_pRedAliq"} = $g["pRedAliq_$k"];
                            $ib->{"{$prefixo}_pAliqEfet"} = $g["pAliqEfet_$k"];
                        }
                    }
                }
                $make->tagIBSCBS($ib);
                if ($c['gTribSN'] !== null) {
                    $sn = new stdClass();
                    $sn->item = $n;
                    $sn->pIBSSN = $c['gTribSN']['pIBSSN'];
                    $sn->vIBSSN = $c['gTribSN']['vIBSSN'];
                    $sn->pCBSSN = $c['gTribSN']['pCBSSN'];
                    $sn->vCBSSN = $c['gTribSN']['vCBSSN'];
                    $make->taggTribSN($sn);
                }
            }

            $vProdTot = Decimal::somar($vProdTot, $item['vProd']);
            $vDescTot = Decimal::somar($vDescTot, $item['vDesc']);
            $vOutroTot = Decimal::somar($vOutroTot, $item['vOutro']);
            $saidaItens[] = [
                'n_item' => $n,
                'codigo' => $item['codigo'],
                'base' => $item['base'],
                'ibscbs' => $c,
                'tributos_aprox' => $tribs[$i],
            ];
        }

        // totais: valores da nossa conta exata, para a lib não somar em float ------------------
        $tot = new stdClass();
        $tot->vProd = Decimal::formatar($vProdTot, 2);
        $tot->vDesc = Decimal::formatar($vDescTot, 2);
        $tot->vOutro = Decimal::formatar($vOutroTot, 2);
        $tot->vNF = $p['vNF'];
        if ($totTrib !== null && !Decimal::ehZero($totTrib['total'])) {
            $tot->vTotTrib = $totTrib['total'];
        }
        $make->tagICMSTot($tot);

        if ($totIbs !== null) {
            $t = new stdClass();
            $t->vBCIBSCBS = $totIbs['vBCIBSCBS'];
            if ($totIbs['temGIBSCBS']) {
                $t->gIBS_vIBS = $totIbs['vIBS'];
                $t->gIBSUF_vIBSUF = $totIbs['vIBSUF'];
                $t->gIBSMun_vIBSMun = $totIbs['vIBSMun'];
                $t->gCBS_vCBS = $totIbs['vCBS'];
            }
            if ($totIbs['temGTribSN']) {
                // texto "0.00" (não float 0): a lib só cria o grupo com valor "não vazio" (W59h-10, rejeição 1275)
                $t->gTribSN_vIBSSN = $totIbs['vIBSSN'];
                $t->gTribSN_vCBSSN = $totIbs['vCBSSN'];
            }
            $make->tagIBSCBSTot($t);
        }

        $tr = new stdClass();
        $tr->modFrete = 9; // sem frete: NFC-e de balcão (rejeição 753 com outro valor)
        $make->tagtransp($tr);

        $pg = new stdClass();
        $pg->vTroco = $pag['vTroco'];
        $make->tagpag($pg);
        foreach ($pag['detPag'] as $d) {
            $make->tagdetPag($d);
        }

        $infCpl = array_filter([
            $nota['informacoes_complementares'],
            $totTrib !== null ? Lei12741::texto($totTrib, $p['ibpt_fonte']) : null,
        ]);
        if ($infCpl) {
            $ia = new stdClass();
            $ia->infCpl = mb_substr(implode(' | ', $infCpl), 0, 2000);
            $make->taginfAdic($ia);
        }

        // Responsável técnico: PE rejeita sem ele (972). Dados da desenvolvedora, do ambiente.
        $rt = $this->config->respTec;
        if ($rt !== null) {
            $r = new stdClass();
            $r->CNPJ = $rt['cnpj'];
            $r->xContato = $rt['contato'];
            $r->email = $rt['email'];
            $r->fone = $rt['fone'];
            if ($rt['csrt'] !== null) {
                $r->CSRT = $rt['csrt'];
                $r->idCSRT = $rt['id_csrt'] ?? '01';
            }
            $make->taginfRespTec($r);
        } elseif (in_array($emit['uf'], ['AL', 'AM', 'MS', 'PE', 'PR', 'SC', 'TO'], true)) {
            throw new ErroValidacao(["a SEFAZ-{$emit['uf']} exige o responsável técnico (rejeição 972): configure NFE_RESP_TEC_* no serviço"]);
        }

        $xml = $make->getXML();
        $errosLib = $make->getErrors();
        if ($errosLib || $xml === '') {
            throw new ErroValidacao(array_map(static fn ($m) => 'montagem: ' . (string) $m, $errosLib ?: ['XML vazio']));
        }

        return [
            'xml' => $xml,
            'chave' => $make->getChave(),
            'vNF' => $p['vNF'],
            'ibscbs' => $totIbs,
            'tributos_aprox' => $totTrib,
            'itens' => $saidaItens,
            'avisos' => $avisos,
        ];
    }
}
