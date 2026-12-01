<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Testes;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use SmokeHouse\Fiscal\Decimal;

final class DecimalTest extends TestCase
{
    /** @return iterable<array{string,int,string}> */
    public static function casos(): iterable
    {
        yield 'meio vai para o par (abaixo)' => ['0.225', 2, '0.22'];
        yield 'meio vai para o par (acima)' => ['0.235', 2, '0.24'];
        yield 'acima do meio sobe' => ['0.2251', 2, '0.23'];
        yield 'abaixo do meio desce' => ['0.2249', 2, '0.22'];
        yield 'inteiro' => ['12', 2, '12.00'];
        yield 'negativo' => ['-0.125', 2, '-0.12'];
        yield 'quatro casas' => ['3.52492', 4, '3.5249'];
        yield 'zero negativo vira zero' => ['-0.001', 2, '0.00'];
    }

    #[DataProvider('casos')]
    public function testArredondaMeioParaOPar(string $valor, int $casas, string $esperado): void
    {
        self::assertSame($esperado, Decimal::arredondar($valor, $casas));
    }

    public function testGabaritoDaCalculadora(): void
    {
        // CHANGELOG 1.7.2 da calculadora-rtc-regime-regular: base 25,00 a 0,9% dá vCBS 0.22.
        self::assertSame('0.22', Decimal::percentual('25.00', '0.9'));
        // Dois itens de 14,00 em 2026: vCBS 0.13 cada.
        self::assertSame('0.13', Decimal::percentual('14.00', '0.9'));
        // Itens de 2.315,79 e 690,52: vCBS 20.84 e 6.21.
        self::assertSame('20.84', Decimal::percentual('2315.79', '0.9'));
        self::assertSame('6.21', Decimal::percentual('690.52', '0.9'));
    }

    public function testFloatNaoPerdeCentavo(): void
    {
        self::assertSame('0.30', Decimal::formatar(Decimal::somar(Decimal::de(0.1), Decimal::de(0.2)), 2));
        self::assertSame('119.9', Decimal::de(119.9));
    }

    public function testRecusaTextoComVirgula(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        Decimal::de('12,50');
    }
}
