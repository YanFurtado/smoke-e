<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Tributos;

use SmokeHouse\Fiscal\Decimal;

/**
 * Lei 12.741/2012 (Lei da transparência): valor aproximado dos tributos no item (vTotTrib) e
 * na nota, pela tabela do IBPT. O banco escolhe a alíquota federal pela origem do produto
 * (nacional ou importado) e manda as três parcelas em percentual; a versão e a data da tabela
 * ficam no HOST › Fiscal (FS-05).
 */
final class Lei12741
{
    /**
     * @param array{federal?:string|int|float, estadual?:string|int|float, municipal?:string|int|float}|null $ibpt percentuais
     * @return array{federal:string, estadual:string, municipal:string, total:string}|null
     */
    public static function item(string $base, ?array $ibpt): ?array
    {
        if ($ibpt === null) {
            return null;
        }
        $out = [];
        foreach (['federal', 'estadual', 'municipal'] as $k) {
            $out[$k] = Decimal::percentual($base, Decimal::de($ibpt[$k] ?? '0'), 2);
        }
        $out['total'] = Decimal::formatar(Decimal::somar($out['federal'], $out['estadual'], $out['municipal']), 2);
        return $out;
    }

    /**
     * @param list<array{federal:string, estadual:string, municipal:string, total:string}|null> $itens
     * @return array{federal:string, estadual:string, municipal:string, total:string}|null
     */
    public static function totais(array $itens): ?array
    {
        $t = ['federal' => '0', 'estadual' => '0', 'municipal' => '0', 'total' => '0'];
        $algum = false;
        foreach ($itens as $i) {
            if ($i === null) {
                continue;
            }
            $algum = true;
            foreach ($t as $k => $v) {
                $t[$k] = Decimal::somar($v, $i[$k]);
            }
        }
        if (!$algum) {
            return null;
        }
        return array_map(fn (string $v) => Decimal::formatar($v, 2), $t);
    }

    /**
     * Texto do DANFE/infCpl: "Trib aprox R$ 1,23 Federal, R$ 0,45 Estadual e R$ 0,00 Municipal. Fonte: IBPT 26.2.A".
     *
     * @param array{federal:string, estadual:string, municipal:string, total:string} $totais
     */
    public static function texto(array $totais, ?string $fonte): string
    {
        $r = fn (string $v) => 'R$ ' . str_replace('.', ',', Decimal::formatar($v, 2));
        $t = sprintf(
            'Trib aprox %s Federal, %s Estadual e %s Municipal.',
            $r($totais['federal']),
            $r($totais['estadual']),
            $r($totais['municipal'])
        );
        if ($fonte !== null && $fonte !== '') {
            $t .= ' Fonte: IBPT ' . mb_substr($fonte, 0, 40);
        }
        return $t;
    }
}
