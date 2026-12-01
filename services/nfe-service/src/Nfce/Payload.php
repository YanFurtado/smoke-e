<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Nfce;

use SmokeHouse\Fiscal\Decimal;
use SmokeHouse\Fiscal\ErroValidacao;
use SmokeHouse\Fiscal\Tributos\IbsCbs;

/**
 * Confere e normaliza o corpo de /v1/nfce/montar e /v1/nfce/emitir (contrato no README).
 * Junta todos os erros numa resposta só, para o HOST mostrar a lista de correções de uma vez.
 */
final class Payload
{
    public const CUF = [
        'AC' => 12, 'AL' => 27, 'AP' => 16, 'AM' => 13, 'BA' => 29, 'CE' => 23, 'DF' => 53, 'ES' => 32, 'GO' => 52,
        'MA' => 21, 'MT' => 51, 'MS' => 50, 'MG' => 31, 'PA' => 15, 'PB' => 25, 'PR' => 41, 'PE' => 26, 'PI' => 22,
        'RJ' => 33, 'RN' => 24, 'RS' => 43, 'RO' => 11, 'RR' => 14, 'SC' => 42, 'SP' => 35, 'SE' => 28, 'TO' => 17,
    ];

    /**
     * @param array<string,mixed> $req
     * @return array<string,mixed>
     */
    public static function validar(array $req): array
    {
        $e = [];
        $out = [];

        $out['ambiente'] = (int) ($req['ambiente'] ?? 0);
        if (!in_array($out['ambiente'], [1, 2], true)) {
            $e[] = 'ambiente deve ser 1 (produção) ou 2 (homologação)';
        }
        $out['loja'] = (string) ($req['loja'] ?? '');
        if (!preg_match('/^[A-Z]{3}$/', $out['loja'])) {
            $e[] = 'loja deve ser o código de 3 letras (PNZ, LEM)';
        }

        // Emitente -----------------------------------------------------------------
        $em = is_array($req['emitente'] ?? null) ? $req['emitente'] : [];
        $end = is_array($em['endereco'] ?? null) ? $em['endereco'] : [];
        $emit = [
            'cnpj' => strtoupper(preg_replace('/[^0-9A-Za-z]/', '', (string) ($em['cnpj'] ?? '')) ?? ''),
            'razao' => self::texto($em['razao'] ?? ''),
            'fantasia' => self::texto($em['fantasia'] ?? '') ?: null,
            'ie' => preg_replace('/\D/', '', (string) ($em['ie'] ?? '')) ?? '',
            'crt' => (int) ($em['crt'] ?? 1),
            'uf' => strtoupper((string) ($em['uf'] ?? '')),
            'endereco' => [
                'logradouro' => self::texto($end['logradouro'] ?? ''),
                'numero' => self::texto($end['numero'] ?? '') ?: 'S/N',
                'complemento' => self::texto($end['complemento'] ?? '') ?: null,
                'bairro' => self::texto($end['bairro'] ?? ''),
                'codigo_municipio' => preg_replace('/\D/', '', (string) ($end['codigo_municipio'] ?? '')) ?? '',
                'municipio' => self::texto($end['municipio'] ?? ''),
                'cep' => preg_replace('/\D/', '', (string) ($end['cep'] ?? '')) ?? '',
                'fone' => (preg_replace('/\D/', '', (string) ($end['fone'] ?? '')) ?? '') ?: null,
            ],
        ];
        // CNPJ alfanumérico (a partir de 07/2026): 12 posições [A-Z0-9] e 2 dígitos verificadores.
        if (!preg_match('/^[A-Z0-9]{12}\d{2}$/', $emit['cnpj'])) {
            $e[] = 'emitente.cnpj inválido (14 posições)';
        }
        if (mb_strlen($emit['razao']) < 2) {
            $e[] = 'emitente.razao (razão social) obrigatória';
        }
        if (!preg_match('/^\d{2,14}$/', $emit['ie'])) {
            $e[] = 'emitente.ie (inscrição estadual) obrigatória';
        }
        if (!in_array($emit['crt'], [1, 2, 3, 4], true)) {
            $e[] = 'emitente.crt deve ser 1, 2, 3 ou 4';
        }
        if (!isset(self::CUF[$emit['uf']])) {
            $e[] = 'emitente.uf inválida';
        }
        if (!preg_match('/^\d{7}$/', $emit['endereco']['codigo_municipio'])) {
            $e[] = 'emitente.endereco.codigo_municipio (IBGE, 7 dígitos) obrigatório';
        }
        foreach (['logradouro', 'bairro', 'municipio'] as $k) {
            if ($emit['endereco'][$k] === '') {
                $e[] = "emitente.endereco.$k obrigatório";
            }
        }
        if (!preg_match('/^\d{8}$/', $emit['endereco']['cep'])) {
            $e[] = 'emitente.endereco.cep com 8 dígitos';
        }
        $out['emitente'] = $emit;

        // Nota ---------------------------------------------------------------------
        $no = is_array($req['nota'] ?? null) ? $req['nota'] : [];
        $nota = [
            'serie' => (int) ($no['serie'] ?? 0),
            'numero' => (int) ($no['numero'] ?? 0),
            'dh_emi' => isset($no['dh_emi']) && $no['dh_emi'] !== '' ? (string) $no['dh_emi'] : null,
            // Reemissão do mesmo número: o cNF da chave anterior (posições 36 a 43), para a chave não mudar a cada tentativa.
            'cnf' => isset($no['cnf']) && $no['cnf'] !== '' ? (string) $no['cnf'] : null,
            'natureza' => self::texto($no['natureza'] ?? '') ?: 'VENDA AO CONSUMIDOR',
            'contingencia' => null,
            'informacoes_complementares' => self::texto($no['informacoes_complementares'] ?? '') ?: null,
        ];
        // P8: série 1 = Terminal 01, 2 = Terminal 02. Faixa 1–889 é a "série normal" do leiaute.
        if ($nota['serie'] < 1 || $nota['serie'] > 889) {
            $e[] = 'nota.serie entre 1 e 889 (a série é a do terminal)';
        }
        if ($nota['numero'] < 1 || $nota['numero'] > 999999999) {
            $e[] = 'nota.numero entre 1 e 999.999.999';
        }
        if ($nota['dh_emi'] !== null && !self::dataHoraComFuso($nota['dh_emi'])) {
            $e[] = 'nota.dh_emi no formato AAAA-MM-DDThh:mm:ss-03:00 (hora do servidor)';
        }
        if ($nota['cnf'] !== null && (!preg_match('/^\d{8}$/', $nota['cnf']) || (int) $nota['cnf'] === $nota['numero'])) {
            $e[] = 'nota.cnf com 8 dígitos e diferente do número da nota (é o cNF da chave anterior)';
        }
        if (mb_strlen($nota['natureza']) > 60) {
            $e[] = 'nota.natureza com até 60 caracteres';
        }
        if (is_array($no['contingencia'] ?? null)) {
            $c = $no['contingencia'];
            $nota['contingencia'] = [
                'desde' => (string) ($c['desde'] ?? ''),
                'motivo' => self::texto($c['motivo'] ?? ''),
            ];
            if (!self::dataHoraComFuso($nota['contingencia']['desde'])) {
                $e[] = 'nota.contingencia.desde (dhCont) no formato AAAA-MM-DDThh:mm:ss-03:00';
            }
            $len = mb_strlen($nota['contingencia']['motivo']);
            if ($len < 15 || $len > 256) {
                $e[] = 'nota.contingencia.motivo (xJust) com 15 a 256 caracteres';
            }
        }
        $out['nota'] = $nota;

        // Consumidor (opcional na NFC-e) -------------------------------------------------
        $out['consumidor'] = null;
        if (is_array($req['consumidor'] ?? null)) {
            $doc = preg_replace('/\D/', '', (string) ($req['consumidor']['cpf_cnpj'] ?? '')) ?? '';
            if ($doc !== '') {
                if (strlen($doc) !== 11 && strlen($doc) !== 14) {
                    $e[] = 'consumidor.cpf_cnpj com 11 (CPF) ou 14 (CNPJ) dígitos';
                }
                $out['consumidor'] = [
                    'cpf_cnpj' => $doc,
                    'nome' => mb_substr(self::texto($req['consumidor']['nome'] ?? ''), 0, 60) ?: null,
                ];
            }
        }

        // IBS/CBS ------------------------------------------------------------------
        try {
            $out['ibscbs'] = IbsCbs::regra(is_array($req['ibscbs'] ?? null) ? $req['ibscbs'] : []);
        } catch (ErroValidacao $x) {
            array_push($e, ...$x->erros);
            $out['ibscbs'] = ['modo' => IbsCbs::NAO_INFORMAR, 'aliquotas' => null, 'simples' => null, 'simples_com_gibscbs' => false, 'cativsn' => '01', 'versao_tabelas' => null, 'teste_2026' => false];
        }
        $out['icms_exigir_st_retido'] = (bool) ($req['icms_exigir_st_retido'] ?? false);
        $out['ibpt_fonte'] = isset($req['ibpt_fonte']) ? (string) $req['ibpt_fonte'] : null;

        // Itens --------------------------------------------------------------------
        $itens = is_array($req['itens'] ?? null) ? array_values($req['itens']) : [];
        if (count($itens) === 0) {
            $e[] = 'nota sem itens';
        }
        if (count($itens) > 990) {
            $e[] = 'no máximo 990 itens por nota';
        }
        $out['itens'] = [];
        $vNF = '0';
        foreach ($itens as $i => $it) {
            $n = $i + 1;
            if (!is_array($it)) {
                $e[] = "item $n inválido";
                continue;
            }
            $item = self::item($it, $n, $e);
            if ($item !== null) {
                $out['itens'][] = $item;
                $vNF = Decimal::somar($vNF, $item['base']);
            }
        }
        $out['vNF'] = Decimal::formatar($vNF, 2);

        // Pagamentos -----------------------------------------------------------------
        $out['pagamentos'] = is_array($req['pagamentos'] ?? null) ? array_values($req['pagamentos']) : [];
        $out['troco'] = $req['troco'] ?? '0';
        if (!is_string($out['troco']) && !is_int($out['troco']) && !is_float($out['troco'])) {
            $e[] = 'troco inválido';
            $out['troco'] = '0';
        }

        if ($e) {
            throw new ErroValidacao($e);
        }
        return $out;
    }

    /**
     * @param array<string,mixed> $it
     * @param list<string> $e
     * @return array<string,mixed>|null
     */
    private static function item(array $it, int $n, array &$e): ?array
    {
        $p = "item $n";
        $descricao = self::texto($it['descricao'] ?? '');
        $icms = is_array($it['icms'] ?? null) ? $it['icms'] : [];
        $pisCofins = is_array($it['pis_cofins'] ?? null) ? $it['pis_cofins'] : [];
        $item = [
            'codigo' => mb_substr(self::texto($it['codigo'] ?? ''), 0, 60),
            'ean' => preg_replace('/\D/', '', (string) ($it['ean'] ?? '')) ?: null,
            'descricao' => $descricao,
            'ncm' => preg_replace('/\D/', '', (string) ($it['ncm'] ?? '')) ?? '',
            'cest' => (preg_replace('/\D/', '', (string) ($it['cest'] ?? '')) ?? '') ?: null,
            'cfop' => preg_replace('/\D/', '', (string) ($it['cfop'] ?? '')) ?? '',
            'unidade' => mb_substr(self::texto($it['unidade'] ?? 'UN') ?: 'UN', 0, 6),
            'icms' => [
                'origem' => (int) ($icms['origem'] ?? 0),
                'csosn' => (string) ($icms['csosn'] ?? ''),
                'st_retido' => is_array($icms['st_retido'] ?? null) ? $icms['st_retido'] : null,
            ],
            'pis_cofins_cst' => (string) ($pisCofins['cst'] ?? '49'),
            'ibscbs' => is_array($it['ibscbs'] ?? null) ? $it['ibscbs'] : [],
            'ibpt' => is_array($it['ibpt'] ?? null) ? $it['ibpt'] : null,
        ];
        if ($item['codigo'] === '') {
            $e[] = "$p: codigo obrigatório";
        }
        if ($descricao === '' || mb_strlen($descricao) > 120) {
            $e[] = "$p: descricao com 1 a 120 caracteres";
        }
        if ($item['ean'] !== null && !preg_match('/^(\d{8}|\d{12,14})$/', $item['ean'])) {
            $e[] = "$p: EAN com 8, 12, 13 ou 14 dígitos";
        }
        if (!preg_match('/^\d{8}$/', $item['ncm'])) {
            $e[] = "$p ($descricao): NCM com 8 dígitos é obrigatório na nota (cadastre no produto)";
        }
        if ($item['cest'] !== null && !preg_match('/^\d{7}$/', $item['cest'])) {
            $e[] = "$p: CEST com 7 dígitos";
        }
        if (!preg_match('/^\d{4}$/', $item['cfop'])) {
            $e[] = "$p: CFOP com 4 dígitos";
        }
        if ($item['icms']['origem'] < 0 || $item['icms']['origem'] > 8) {
            $e[] = "$p: origem da mercadoria de 0 a 8";
        }
        if (!in_array($item['pis_cofins_cst'], ['49', '99', '07', '08'], true)) {
            // Simples: sem destaque de PIS/Cofins no item (CST 49). Outros CSTs pedem alíquota.
            $e[] = "$p: CST de PIS/Cofins {$item['pis_cofins_cst']} não é emitido (Simples usa 49)";
        }

        try {
            $q = Decimal::de(self::numero($it['quantidade'] ?? null));
            $vu = Decimal::de(self::numero($it['valor_unitario'] ?? null));
            $desc = Decimal::de(self::numero($it['desconto'] ?? '0'));
            $outros = Decimal::de(self::numero($it['outros'] ?? '0'));
        } catch (\InvalidArgumentException) {
            $e[] = "$p: quantidade, valor_unitario, desconto e outros têm de ser números (ponto decimal)";
            return null;
        }
        if (Decimal::comparar($q, '0') <= 0) {
            $e[] = "$p: quantidade maior que zero";
        }
        if (Decimal::comparar($vu, '0') < 0 || Decimal::comparar($desc, '0') < 0 || Decimal::comparar($outros, '0') < 0) {
            $e[] = "$p: valores não podem ser negativos";
        }
        $vProd = Decimal::arredondar(Decimal::multiplicar($q, $vu), 2);
        $vDesc = Decimal::arredondar($desc, 2);
        $vOutro = Decimal::arredondar($outros, 2);
        if (Decimal::comparar($vDesc, $vProd) > 0) {
            $e[] = "$p: desconto maior que o valor do item";
        }
        $item['quantidade'] = $q;
        $item['valor_unitario'] = $vu;
        $item['vProd'] = $vProd;
        $item['vDesc'] = $vDesc;
        $item['vOutro'] = $vOutro;
        // Base do item = vProd − vDesc + vOutro (NFC-e de balcão: sem frete nem seguro).
        $item['base'] = Decimal::formatar(Decimal::somar(Decimal::subtrair($vProd, $vDesc), $vOutro), 2);
        return $item;
    }

    private static function numero(mixed $v): string|int|float|null
    {
        if ($v === null || is_string($v) || is_int($v) || is_float($v)) {
            return $v;
        }
        throw new \InvalidArgumentException('não numérico');
    }

    private static function texto(mixed $v): string
    {
        if (!is_scalar($v)) {
            return '';
        }
        // Tira quebras e espaços repetidos: o leiaute recusa \n em xProd e natOp.
        return trim(preg_replace('/\s+/u', ' ', (string) $v) ?? '');
    }

    private static function dataHoraComFuso(string $v): bool
    {
        return (bool) preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/', $v);
    }
}
