<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Tributos;

use SmokeHouse\Fiscal\Decimal;
use SmokeHouse\Fiscal\ErroValidacao;

/**
 * Grupo IBSCBS do item e IBSCBSTot dos totais (NT 2025.002-RTC v1.53 e NT 2026.005 v1.00).
 * Fontes e pontos a confirmar com o contador: docs/ibs-cbs.md.
 *
 * Modos (o banco decide qual vale para a nota, pela data do servidor e pela opção P2 da loja):
 * - nao_informar: sem grupo. Emitente do Simples em 2026 (LC 214, art. 348, III, c: as alíquotas
 *   de teste de 2026 não se aplicam ao Simples; a UB12-10 só vale para CRT 3).
 * - regular: grupo gIBSCBS com gIBSUF, gIBSMun e gCBS. É o "por fora" do Simples (tpRegimeIBSCBS=1)
 *   e o formato que a calculadora da Receita gera e valida (teste 2026: CBS 0,9 e IBS UF 0,1).
 * - simples: Simples "dentro do DAS" (P2): grupo gTribSN (gIBSSN e gCBSSN) com as alíquotas
 *   efetivas do PGDAS-D e, só se o CST exigir, gIBSCBS (nota (*) da tabela 2.3 da NT 2026.005).
 *
 * Conta: base arredondada a 2 casas; alíquota efetiva com redução arredondada a 4 casas e é ela
 * que multiplica a base; valores com 2 casas, meio para o par; vIBS = vIBSUF + vIBSMun exibidos;
 * totais = soma dos valores exibidos nos itens. É o mesmo da calculadora 1.7.2/1.7.3.
 */
final class IbsCbs
{
    public const NAO_INFORMAR = 'nao_informar';
    public const REGULAR = 'regular';
    public const SIMPLES = 'simples';

    public const MODOS = [self::NAO_INFORMAR, self::REGULAR, self::SIMPLES];

    /** CSTs sem o grupo gIBSCBS (ind_gIBSCBS = 0 na tabela de CST): isenção e imunidade. */
    private const CST_SEM_GRUPO = ['400', '410'];

    /**
     * Valida a regra da nota (bloco "ibscbs" do payload) e devolve normalizada.
     *
     * @param array<string,mixed> $regra
     * @return array{modo:string, aliquotas:?array{ibs_uf:string,ibs_mun:string,cbs:string}, simples:?array{p_ibs:string,p_cbs:string}, simples_com_gibscbs:bool, cativsn:string, versao_tabelas:?string, teste_2026:bool}
     */
    public static function regra(array $regra): array
    {
        $erros = [];
        $modo = (string) ($regra['modo'] ?? self::NAO_INFORMAR);
        if (!in_array($modo, self::MODOS, true)) {
            throw new ErroValidacao(['ibscbs.modo deve ser nao_informar, regular ou simples']);
        }
        $aliquotas = null;
        $simples = null;
        $comGrupo = (bool) ($regra['simples_com_gibscbs'] ?? false);
        if ($modo === self::REGULAR || ($modo === self::SIMPLES && $comGrupo)) {
            $a = $regra['aliquotas'] ?? null;
            if (!is_array($a)) {
                $erros[] = 'ibscbs.aliquotas (ibs_uf, ibs_mun, cbs) é obrigatório neste modo';
            } else {
                $aliquotas = [];
                foreach (['ibs_uf', 'ibs_mun', 'cbs'] as $k) {
                    $aliquotas[$k] = self::aliquota($a[$k] ?? null, "ibscbs.aliquotas.$k", $erros);
                }
            }
        }
        if ($modo === self::SIMPLES) {
            $s = $regra['simples'] ?? null;
            if (!is_array($s)) {
                $erros[] = 'ibscbs.simples (p_ibs, p_cbs: alíquotas efetivas do PGDAS-D) é obrigatório no modo simples';
            } else {
                $simples = [
                    'p_ibs' => self::aliquota($s['p_ibs'] ?? null, 'ibscbs.simples.p_ibs', $erros),
                    'p_cbs' => self::aliquota($s['p_cbs'] ?? null, 'ibscbs.simples.p_cbs', $erros),
                ];
            }
        }
        $cativsn = (string) ($regra['cativsn'] ?? '01');
        if (!in_array($cativsn, ['01', '02', '03', '04', '90'], true)) {
            $erros[] = 'ibscbs.cativsn deve ser 01, 02, 03, 04 ou 90 (NT 2026.005, I17d)';
        }
        if ($erros) {
            throw new ErroValidacao($erros);
        }
        return [
            'modo' => $modo,
            'aliquotas' => $aliquotas,
            'simples' => $simples,
            'simples_com_gibscbs' => $comGrupo,
            'cativsn' => $cativsn,
            'versao_tabelas' => isset($regra['versao_tabelas']) ? (string) $regra['versao_tabelas'] : null,
            // true = alíquotas de teste de 2026 em homologação (sem tpRegimeIBSCBS); false no "por fora" de 2027.
            'teste_2026' => (bool) ($regra['teste_2026'] ?? false),
        ];
    }

    /**
     * Calcula o grupo do item.
     *
     * @param string $base valor do item que forma a base (vProd − vDesc + vFrete + vSeg + vOutro; no Simples
     *                     não há ICMS próprio, PIS nem Cofins destacados para subtrair). A fórmula da UB16-10
     *                     está "aguardando orientação normativa" e foi removida das validações (NT 2026.008).
     * @param array{cst:string, cclasstrib:string, exige_gibscbs?:bool, reducao?:array{ibs_uf?:string, ibs_mun?:string, cbs?:string}} $classificacao
     * @param array<string,mixed> $regra saída de regra()
     * @return array{CST:string, cClassTrib:string, vBC:string, gIBSCBS:?array<string,string>, gTribSN:?array<string,string>}|null
     */
    public static function calcularItem(string $base, array $classificacao, array $regra): ?array
    {
        if ($regra['modo'] === self::NAO_INFORMAR) {
            return null;
        }
        $cst = (string) ($classificacao['cst'] ?? '');
        $cClass = (string) ($classificacao['cclasstrib'] ?? '');
        $erros = [];
        if (!preg_match('/^\d{3}$/', $cst)) {
            $erros[] = 'CST do IBS/CBS deve ter 3 dígitos (cadastro do produto)';
        }
        if (!preg_match('/^\d{6}$/', $cClass)) {
            $erros[] = 'cClassTrib deve ter 6 dígitos (cadastro do produto)';
        }
        $reducao = $classificacao['reducao'] ?? [];
        $temReducao = false;
        foreach (['ibs_uf', 'ibs_mun', 'cbs'] as $k) {
            if (isset($reducao[$k]) && !Decimal::ehZero(Decimal::de($reducao[$k]))) {
                $temReducao = true;
            }
        }
        if ($temReducao && $cst === '000') {
            // Tabela de CST: o 000 tem ind_gRed = 0; UB26-10 rejeita (1032).
            $erros[] = 'CST 000 (tributação integral) não aceita redução de alíquota: confira o CST do produto';
        }
        if ($erros) {
            throw new ErroValidacao($erros);
        }

        $vBC = Decimal::arredondar($base, 2);
        $exigeGrupo = (bool) ($classificacao['exige_gibscbs'] ?? !in_array($cst, self::CST_SEM_GRUPO, true));
        $informarGIBSCBS = $exigeGrupo
            && ($regra['modo'] === self::REGULAR || ($regra['modo'] === self::SIMPLES && $regra['simples_com_gibscbs']));

        $g = null;
        if ($informarGIBSCBS) {
            $a = $regra['aliquotas'];
            $uf = self::parcela($vBC, $a['ibs_uf'], $reducao['ibs_uf'] ?? null);
            $mun = self::parcela($vBC, $a['ibs_mun'], $reducao['ibs_mun'] ?? null);
            $cbs = self::parcela($vBC, $a['cbs'], $reducao['cbs'] ?? null);
            $g = [
                'vBC' => $vBC,
                'pIBSUF' => $uf['p'],
                'vIBSUF' => $uf['v'],
                'pIBSMun' => $mun['p'],
                'vIBSMun' => $mun['v'],
                'vIBS' => Decimal::formatar(Decimal::somar($uf['v'], $mun['v']), 2),
                'pCBS' => $cbs['p'],
                'vCBS' => $cbs['v'],
            ];
            foreach (['uf' => $uf, 'mun' => $mun, 'cbs' => $cbs] as $nome => $parte) {
                if ($parte['pRedAliq'] !== null) {
                    $g["pRedAliq_$nome"] = $parte['pRedAliq'];
                    $g["pAliqEfet_$nome"] = $parte['pAliqEfet'];
                }
            }
        }

        $sn = null;
        if ($regra['modo'] === self::SIMPLES) {
            $s = $regra['simples'];
            $sn = [
                'vBC' => $vBC,
                'pIBSSN' => Decimal::formatar($s['p_ibs'], 4),
                'vIBSSN' => Decimal::percentual($vBC, $s['p_ibs'], 2),
                'pCBSSN' => Decimal::formatar($s['p_cbs'], 4),
                'vCBSSN' => Decimal::percentual($vBC, $s['p_cbs'], 2),
            ];
        }

        return ['CST' => $cst, 'cClassTrib' => $cClass, 'vBC' => $vBC, 'gIBSCBS' => $g, 'gTribSN' => $sn];
    }

    /**
     * Totais (IBSCBSTot): soma dos valores exibidos nos itens.
     *
     * @param list<array<string,mixed>|null> $itens saídas de calcularItem()
     * @return array{vBCIBSCBS:string, vIBSUF:string, vIBSMun:string, vIBS:string, vCBS:string, vIBSSN:string, vCBSSN:string, temGIBSCBS:bool, temGTribSN:bool}|null
     */
    public static function totais(array $itens): ?array
    {
        $t = ['vBCIBSCBS' => '0', 'vIBSUF' => '0', 'vIBSMun' => '0', 'vIBS' => '0', 'vCBS' => '0', 'vIBSSN' => '0', 'vCBSSN' => '0'];
        $algum = false;
        $temG = false;
        $temSN = false;
        foreach ($itens as $i) {
            if ($i === null) {
                continue;
            }
            $algum = true;
            // vBCIBSCBS (W35) é 1-1 no schema. Com gTribSN sem gIBSCBS a NT não diz o que somar:
            // usamos a base do item, como o total "vBC" da calculadora do Simples. A confirmar.
            $t['vBCIBSCBS'] = Decimal::somar($t['vBCIBSCBS'], $i['vBC']);
            if ($i['gIBSCBS'] !== null) {
                $temG = true;
                foreach (['vIBSUF', 'vIBSMun', 'vIBS', 'vCBS'] as $k) {
                    $t[$k] = Decimal::somar($t[$k], $i['gIBSCBS'][$k]);
                }
            }
            if ($i['gTribSN'] !== null) {
                $temSN = true;
                $t['vIBSSN'] = Decimal::somar($t['vIBSSN'], $i['gTribSN']['vIBSSN']);
                $t['vCBSSN'] = Decimal::somar($t['vCBSSN'], $i['gTribSN']['vCBSSN']);
            }
        }
        if (!$algum) {
            return null;
        }
        $out = [];
        foreach ($t as $k => $v) {
            $out[$k] = Decimal::formatar($v, 2);
        }
        $out['temGIBSCBS'] = $temG;
        $out['temGTribSN'] = $temSN;
        return $out;
    }

    /**
     * Confere os valores que o banco gravou (fonte da verdade) com o cálculo do serviço.
     * Os dois usam a mesma regra; qualquer diferença é erro de versão de regra e bloqueia a nota,
     * para o XML nunca sair diferente do que ficou gravado em nfce_itens_tributos.
     *
     * @param array<string,mixed>|null $calculado
     * @param array<string,mixed> $informado chaves do XML (vBC, vIBSUF, vIBSMun, vIBS, vCBS, vIBSSN, vCBSSN)
     * @return list<string>
     */
    public static function conferir(?array $calculado, array $informado, int $nItem): array
    {
        if ($calculado === null) {
            return $informado ? ["item $nItem: o banco mandou valores de IBS/CBS, mas a nota está no modo nao_informar"] : [];
        }
        $plano = ['vBC' => $calculado['vBC']];
        foreach (['gIBSCBS', 'gTribSN'] as $grupo) {
            foreach (($calculado[$grupo] ?? []) as $k => $v) {
                if (str_starts_with($k, 'v')) {
                    $plano[$k] = $v;
                }
            }
        }
        $erros = [];
        foreach ($informado as $k => $v) {
            if (!array_key_exists($k, $plano)) {
                $erros[] = "item $nItem: $k informado pelo banco não existe neste modo";
                continue;
            }
            if (Decimal::comparar(Decimal::de($v), $plano[$k]) !== 0) {
                $erros[] = "item $nItem: $k do banco ($v) difere do cálculo do serviço ({$plano[$k]})";
            }
        }
        return $erros;
    }

    /** @return array{p:string, v:string, pRedAliq:?string, pAliqEfet:?string} */
    private static function parcela(string $vBC, string $aliquota, mixed $reducao): array
    {
        $p = Decimal::formatar($aliquota, 4);
        if ($reducao === null || Decimal::ehZero(Decimal::de($reducao))) {
            return ['p' => $p, 'v' => Decimal::percentual($vBC, $aliquota, 2), 'pRedAliq' => null, 'pAliqEfet' => null];
        }
        // UB28-10/UB47-10/UB66-10: pAliqEfet = p × (1 − pRedAliq/100), 4 casas; é ela que multiplica a base.
        $fator = Decimal::subtrair('1', Decimal::dividir(Decimal::de($reducao), '100'));
        $efetiva = Decimal::arredondar(Decimal::multiplicar($aliquota, $fator), 4);
        return [
            'p' => $p,
            'v' => Decimal::percentual($vBC, $efetiva, 2),
            'pRedAliq' => Decimal::formatar(Decimal::de($reducao), 4),
            'pAliqEfet' => $efetiva,
        ];
    }

    /** @param list<string> $erros */
    private static function aliquota(mixed $valor, string $campo, array &$erros): string
    {
        if ($valor === null || $valor === '') {
            $erros[] = "$campo é obrigatório";
            return '0';
        }
        if (!is_int($valor) && !is_float($valor) && !is_string($valor)) {
            $erros[] = "$campo inválido";
            return '0';
        }
        try {
            $v = Decimal::de($valor);
        } catch (\InvalidArgumentException) {
            $erros[] = "$campo inválido";
            return '0';
        }
        if (Decimal::comparar($v, '0') < 0 || Decimal::comparar($v, '100') >= 0) {
            $erros[] = "$campo fora da faixa (0 a 99,9999)";
        }
        return $v;
    }
}
