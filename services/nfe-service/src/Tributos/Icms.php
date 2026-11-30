<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Tributos;

use SmokeHouse\Fiscal\Decimal;
use stdClass;

/**
 * ICMS do emitente do Simples Nacional (CRT 1): grupo ICMSSN do item.
 *
 * A tributação vem do CADASTRO DO PRODUTO (CSOSN, CFOP, CEST, origem); o serviço só confere a
 * coerência e monta o grupo. A regra P5 abaixo é a sugestão para o cadastro, PROVISÓRIA até o
 * contador confirmar produto a produto (pdv/00-escopo-e-decisoes.md, P5).
 */
final class Icms
{
    /** CSOSN que a loja (varejista, substituída) emite. 201/202/203 são de quem retém ST: não é o caso. */
    public const CSOSN_ACEITOS = ['102', '103', '300', '400', '500', '900'];

    /** NCM com ST de tabaco (P5): 2402 cigarros, charutos e cigarrilhas; 2403 fumo. */
    public const NCM_TABACO = ['2402', '2403'];

    /**
     * Sugestão de tributação pelo NCM (P5, provisória). Usada pelo cadastro e pelos testes; a nota
     * sempre usa o que está gravado no produto.
     *
     * @return array{csosn:string, cfop:string, exige_cest:bool, provisorio:true}
     */
    public static function padraoP5(string $ncm): array
    {
        $ncm = preg_replace('/\D/', '', $ncm) ?? '';
        if (in_array(substr($ncm, 0, 4), self::NCM_TABACO, true)) {
            return ['csosn' => '500', 'cfop' => '5405', 'exige_cest' => true, 'provisorio' => true];
        }
        return ['csosn' => '102', 'cfop' => '5102', 'exige_cest' => false, 'provisorio' => true];
    }

    /**
     * Confere o item antes de montar. Erros bloqueiam a nota (P15: a venda fica aberta e o
     * gerente corrige o produto no HOST).
     *
     * @param array<string,mixed> $item item normalizado do payload
     * @return list<string>
     */
    public static function validar(array $item, int $nItem, bool $exigirStRetido): array
    {
        $erros = [];
        $p = "item $nItem ({$item['descricao']})";
        $csosn = (string) ($item['icms']['csosn'] ?? '');
        $cfop = (string) $item['cfop'];
        $ncm = (string) $item['ncm'];
        $cest = (string) ($item['cest'] ?? '');

        if (!in_array($csosn, self::CSOSN_ACEITOS, true)) {
            $erros[] = "$p: CSOSN $csosn não é emitido pela loja (aceitos: " . implode(', ', self::CSOSN_ACEITOS) . ')';
        }
        if (!preg_match('/^5\d{3}$/', $cfop)) {
            $erros[] = "$p: NFC-e é sempre operação interna; o CFOP tem de começar com 5";
        }
        $tabaco = in_array(substr($ncm, 0, 4), self::NCM_TABACO, true);
        if ($tabaco && $cest === '') {
            $erros[] = "$p: cigarro, charuto e fumo (NCM 2402 e 2403) exigem CEST no cadastro";
        }
        if ($csosn === '500') {
            if ($cfop !== '5405') {
                $erros[] = "$p: CSOSN 500 (ICMS cobrado antes por ST) pede CFOP 5405; o cadastro tem $cfop";
            }
            if ($cest === '') {
                $erros[] = "$p: mercadoria com ST (CSOSN 500) exige CEST no cadastro";
            }
            $st = $item['icms']['st_retido'] ?? null;
            if ($st === null && $exigirStRetido) {
                $erros[] = "$p: a loja está configurada para informar o ICMS-ST retido (vBCSTRet, pST, vICMSSTRet) e o produto não tem esses valores";
            }
            if (is_array($st)) {
                foreach (['vBCSTRet', 'pST', 'vICMSSTRet'] as $k) {
                    if (!isset($st[$k]) || $st[$k] === '') {
                        $erros[] = "$p: ICMS-ST retido incompleto, falta $k";
                    }
                }
            }
        } elseif ($cfop === '5405') {
            $erros[] = "$p: CFOP 5405 é de mercadoria com ST; com CSOSN $csosn o certo é 5102 (ou mude o CSOSN para 500)";
        }
        return $erros;
    }

    /**
     * Tabaco sem CSOSN 500 não bloqueia (P5 é provisória e o contador decide produto a produto),
     * mas volta como aviso na resposta.
     *
     * @return list<string>
     */
    public static function avisos(array $item, int $nItem): array
    {
        $ncm = (string) $item['ncm'];
        $csosn = (string) ($item['icms']['csosn'] ?? '');
        if (in_array(substr($ncm, 0, 4), self::NCM_TABACO, true) && $csosn !== '500') {
            return ["item $nItem: NCM {$ncm} costuma ter ST (P5 sugere CSOSN 500 e CFOP 5405); o cadastro tem CSOSN $csosn. Confirmar com o contador."];
        }
        return [];
    }

    /**
     * Grupo para Make::tagICMSSN.
     *
     * @param array<string,mixed> $item
     */
    public static function std(array $item, int $nItem): stdClass
    {
        $std = new stdClass();
        $std->item = $nItem;
        $std->orig = (int) ($item['icms']['origem'] ?? 0);
        $std->CSOSN = (string) $item['icms']['csosn'];
        if ($std->CSOSN === '500' && is_array($item['icms']['st_retido'] ?? null)) {
            $st = $item['icms']['st_retido'];
            // ICMSSN500: vBCSTRet, pST, vICMSSubstituto (opcional) e vICMSSTRet vão juntos; FCP retido se houver.
            $std->vBCSTRet = Decimal::formatar(Decimal::de($st['vBCSTRet']), 2);
            $std->pST = Decimal::formatar(Decimal::de($st['pST']), 4);
            if (isset($st['vICMSSubstituto']) && $st['vICMSSubstituto'] !== '') {
                $std->vICMSSubstituto = Decimal::formatar(Decimal::de($st['vICMSSubstituto']), 2);
            }
            $std->vICMSSTRet = Decimal::formatar(Decimal::de($st['vICMSSTRet']), 2);
            if (isset($st['vBCFCPSTRet'], $st['pFCPSTRet'], $st['vFCPSTRet'])) {
                $std->vBCFCPSTRet = Decimal::formatar(Decimal::de($st['vBCFCPSTRet']), 2);
                $std->pFCPSTRet = Decimal::formatar(Decimal::de($st['pFCPSTRet']), 4);
                $std->vFCPSTRet = Decimal::formatar(Decimal::de($st['vFCPSTRet']), 2);
            }
        }
        return $std;
    }

    /**
     * ST retido proporcional à quantidade vendida, a partir dos valores unitários do cadastro
     * (vindos do XML de compra). O banco também pode mandar os valores já prontos.
     *
     * @param array{vBCSTRet_unit:string, pST:string, vICMSSTRet_unit:string, vICMSSubstituto_unit?:string} $unit
     * @return array{vBCSTRet:string, pST:string, vICMSSTRet:string, vICMSSubstituto?:string}
     */
    public static function stRetidoPorQuantidade(array $unit, string $quantidade): array
    {
        $out = [
            'vBCSTRet' => Decimal::arredondar(Decimal::multiplicar($unit['vBCSTRet_unit'], $quantidade), 2),
            'pST' => Decimal::formatar($unit['pST'], 4),
            'vICMSSTRet' => Decimal::arredondar(Decimal::multiplicar($unit['vICMSSTRet_unit'], $quantidade), 2),
        ];
        if (isset($unit['vICMSSubstituto_unit'])) {
            $out['vICMSSubstituto'] = Decimal::arredondar(Decimal::multiplicar($unit['vICMSSubstituto_unit'], $quantidade), 2);
        }
        return $out;
    }
}
