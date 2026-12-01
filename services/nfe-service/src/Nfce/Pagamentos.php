<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Nfce;

use SmokeHouse\Fiscal\Decimal;
use stdClass;

/**
 * Grupo pag (YA): um detPag por forma, vTroco e dados do cartão (FS-03).
 * O banco traduz a forma da loja para o tPag (tabela no README).
 */
final class Pagamentos
{
    /** tPag do leiaute (NT 2016.002, 2020.006, 2023.004). */
    public const TPAG = [
        '01' => 'Dinheiro', '02' => 'Cheque', '03' => 'Cartão de crédito', '04' => 'Cartão de débito',
        '05' => 'Crédito loja', '10' => 'Vale alimentação', '11' => 'Vale refeição', '12' => 'Vale presente',
        '13' => 'Vale combustível', '15' => 'Boleto', '16' => 'Depósito', '17' => 'PIX dinâmico',
        '18' => 'Transferência, carteira digital', '19' => 'Fidelidade, cashback, crédito virtual',
        '20' => 'PIX estático', '21' => 'Crédito em loja', '22' => 'Pagamento eletrônico não informado',
        '90' => 'Sem pagamento', '99' => 'Outros',
    ];

    /** Formas que levam o grupo card. PIX (17) exige desde a NT 2025.001 (rejeição 391 sem ele). */
    public const COM_CARTAO = ['03', '04', '17'];

    /**
     * @param list<array<string,mixed>> $pagamentos
     * @return array{vTroco:?string, detPag:list<stdClass>, erros:list<string>}
     */
    public static function montar(array $pagamentos, string|int|float|null $troco, string $vNF): array
    {
        $erros = [];
        $det = [];
        $soma = '0';
        if (count($pagamentos) === 0) {
            $erros[] = 'pagamentos: informe ao menos uma forma';
        }
        if (count($pagamentos) > 100) {
            $erros[] = 'pagamentos: no máximo 100 formas';
        }
        foreach (array_values($pagamentos) as $i => $p) {
            $n = $i + 1;
            $tPag = str_pad((string) ($p['tpag'] ?? ''), 2, '0', STR_PAD_LEFT);
            if (!isset(self::TPAG[$tPag])) {
                $erros[] = "pagamento $n: tPag $tPag inválido";
                continue;
            }
            if (in_array($tPag, ['15', '90'], true)) {
                // Boleto não existe no PDV (P7); "sem pagamento" não cabe em venda de balcão.
                $erros[] = "pagamento $n: tPag $tPag não é usado na NFC-e da loja";
                continue;
            }
            try {
                $valor = Decimal::arredondar(Decimal::de($p['valor'] ?? null), 2);
            } catch (\InvalidArgumentException) {
                $erros[] = "pagamento $n: valor inválido";
                continue;
            }
            if (Decimal::comparar($valor, '0') <= 0) {
                $erros[] = "pagamento $n: valor tem de ser maior que zero";
                continue;
            }
            $soma = Decimal::somar($soma, $valor);
            $std = new stdClass();
            $std->indPag = 0; // à vista (crédito parcelado na maquininha continua "à vista" para a loja)
            $std->tPag = $tPag;
            $std->vPag = $valor;
            if ($tPag === '99') {
                $desc = trim((string) ($p['descricao'] ?? ''));
                if (mb_strlen($desc) < 2) {
                    $erros[] = "pagamento $n: tPag 99 (outros) exige a descrição da forma (xPag)";
                }
                $std->xPag = mb_substr($desc, 0, 60);
            }
            if (in_array($tPag, self::COM_CARTAO, true)) {
                $c = is_array($p['cartao'] ?? null) ? $p['cartao'] : [];
                // 1 = pagamento integrado (TEF); 2 = maquininha não integrada (POS). PE exige o
                // integrado quando a loja tiver TEF; até lá vai 2 (a confirmar com o contador).
                $std->tpIntegra = (int) ($c['tp_integra'] ?? 2);
                if (!in_array($std->tpIntegra, [1, 2], true)) {
                    $erros[] = "pagamento $n: cartao.tp_integra deve ser 1 (TEF) ou 2 (POS)";
                }
                $cnpj = preg_replace('/\D/', '', (string) ($c['cnpj_credenciadora'] ?? '')) ?? '';
                if ($cnpj !== '') {
                    $std->CNPJ = $cnpj;
                }
                if (!empty($c['bandeira'])) {
                    $std->tBand = str_pad((string) $c['bandeira'], 2, '0', STR_PAD_LEFT);
                }
                if (!empty($c['autorizacao'])) {
                    $std->cAut = mb_substr((string) $c['autorizacao'], 0, 128);
                }
                if ($std->tpIntegra === 1 && ($cnpj === '' || empty($c['autorizacao']))) {
                    $erros[] = "pagamento $n: pagamento integrado (TEF) exige CNPJ da credenciadora e código de autorização";
                }
            }
            $det[] = $std;
        }

        $vTroco = null;
        try {
            $trocoInformado = Decimal::arredondar(Decimal::de($troco), 2);
        } catch (\InvalidArgumentException) {
            $erros[] = 'troco inválido';
            $trocoInformado = '0.00';
        }
        $esperado = Decimal::arredondar(Decimal::subtrair($soma, $vNF), 2);
        if (Decimal::comparar($esperado, '0') < 0) {
            $erros[] = "pagamentos somam $soma, menos que o total da nota ($vNF)";
        } elseif (Decimal::comparar($trocoInformado, $esperado) !== 0) {
            $erros[] = "troco informado ($trocoInformado) difere de pagamentos − total ($esperado)";
        }
        if (Decimal::comparar($esperado, '0') > 0) {
            $vTroco = $esperado;
        }
        return ['vTroco' => $vTroco, 'detPag' => $det, 'erros' => $erros];
    }
}
