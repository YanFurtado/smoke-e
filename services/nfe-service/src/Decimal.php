<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal;

use InvalidArgumentException;

/**
 * Conta de dinheiro com texto decimal exato (bcmath), sem float.
 *
 * Arredondamento: meio para o par ("banker's rounding"), o mesmo da calculadora da Receita
 * (CHANGELOG 1.7.2 da calculadora-rtc-regime-regular: "empates continuam indo para o par:
 * base 25,00 a 0,9% dá vCBS 0.22"). A NT 2025.002 só fixa a tolerância de 0,01; o método
 * fica igual ao do gabarito para os testes compararem centavo a centavo.
 */
final class Decimal
{
    private const ESCALA = 12;

    /** Normaliza número ou texto ("12,50" não: só ponto) para texto decimal. */
    public static function de(int|float|string|null $valor): string
    {
        if ($valor === null || $valor === '') {
            return '0';
        }
        if (is_int($valor)) {
            return (string) $valor;
        }
        if (is_float($valor)) {
            if (!is_finite($valor)) {
                throw new InvalidArgumentException('número inválido');
            }
            // 10 casas bastam para dinheiro e alíquota; evita a notação 1.0E-5.
            return self::limpar(sprintf('%.10F', $valor));
        }
        $texto = trim($valor);
        if (!preg_match('/^-?\d+(\.\d+)?$/', $texto)) {
            throw new InvalidArgumentException('número inválido: use dígitos e ponto decimal');
        }
        return self::limpar($texto);
    }

    public static function somar(string ...$valores): string
    {
        $total = '0';
        foreach ($valores as $v) {
            $total = bcadd($total, self::de($v), self::ESCALA);
        }
        return self::limpar($total);
    }

    public static function subtrair(string $a, string $b): string
    {
        return self::limpar(bcsub(self::de($a), self::de($b), self::ESCALA));
    }

    public static function multiplicar(string $a, string $b): string
    {
        return self::limpar(bcmul(self::de($a), self::de($b), self::ESCALA));
    }

    public static function dividir(string $a, string $b): string
    {
        if (bccomp(self::de($b), '0', self::ESCALA) === 0) {
            throw new InvalidArgumentException('divisão por zero');
        }
        return self::limpar(bcdiv(self::de($a), self::de($b), self::ESCALA));
    }

    /** base × percentual ÷ 100, arredondado a $casas (meio para o par). */
    public static function percentual(string $base, string $percentual, int $casas = 2): string
    {
        return self::arredondar(bcdiv(bcmul(self::de($base), self::de($percentual), self::ESCALA), '100', self::ESCALA), $casas);
    }

    public static function comparar(string $a, string $b): int
    {
        return bccomp(self::de($a), self::de($b), self::ESCALA);
    }

    public static function ehZero(string $a): bool
    {
        return self::comparar($a, '0') === 0;
    }

    /** Arredonda meio para o par e devolve com exatamente $casas casas ("0.20"). */
    public static function arredondar(string $valor, int $casas = 2): string
    {
        $v = self::de($valor);
        $negativo = str_starts_with($v, '-');
        $abs = $negativo ? substr($v, 1) : $v;
        $fator = bcpow('10', (string) $casas, 0);
        $deslocado = bcmul($abs, $fator, self::ESCALA);
        $inteiro = bcadd($deslocado, '0', 0); // trunca
        $resto = bcsub($deslocado, $inteiro, self::ESCALA);
        $cmp = bccomp($resto, '0.5', self::ESCALA);
        if ($cmp > 0 || ($cmp === 0 && bcmod($inteiro, '2', 0) !== '0')) {
            $inteiro = bcadd($inteiro, '1', 0);
        }
        $resultado = bcdiv($inteiro, $fator, $casas);
        if ($negativo && bccomp($resultado, '0', $casas) !== 0) {
            $resultado = '-' . $resultado;
        }
        return self::formatar($resultado, $casas);
    }

    /** Formata com exatamente $casas casas (sem arredondar além do que já veio). */
    public static function formatar(string $valor, int $casas = 2): string
    {
        $v = self::de($valor);
        return bcadd($v, '0', $casas);
    }

    /** Diferença absoluta entre dois valores. */
    public static function diferenca(string $a, string $b): string
    {
        $d = self::subtrair($a, $b);
        return str_starts_with($d, '-') ? substr($d, 1) : $d;
    }

    private static function limpar(string $v): string
    {
        if (str_contains($v, '.')) {
            $v = rtrim(rtrim($v, '0'), '.');
        }
        if ($v === '' || $v === '-' || $v === '-0') {
            return '0';
        }
        return $v;
    }
}
