<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Testes;

use PHPUnit\Framework\TestCase;
use SmokeHouse\Fiscal\ErroValidacao;
use SmokeHouse\Fiscal\Tributos\IbsCbs;

/** FS-07: grupo IBSCBS do item e IBSCBSTot (NT 2025.002 v1.53, NT 2026.005). */
final class IbsCbsTest extends TestCase
{
    private const INTEGRAL = ['cst' => '000', 'cclasstrib' => '000001'];

    public function testNaoInformarNaoGeraGrupo(): void
    {
        $r = IbsCbs::regra(['modo' => 'nao_informar']);
        self::assertNull(IbsCbs::calcularItem('100.00', self::INTEGRAL, $r));
        self::assertNull(IbsCbs::totais([null, null]));
    }

    public function testTeste2026CbsNoveDecimosIbsUmDecimo(): void
    {
        $r = IbsCbs::regra(['modo' => 'regular', 'teste_2026' => true, 'aliquotas' => ['ibs_uf' => '0.1', 'ibs_mun' => '0', 'cbs' => '0.9']]);
        $i = IbsCbs::calcularItem('25.00', self::INTEGRAL, $r);
        self::assertSame('000', $i['CST']);
        self::assertSame('000001', $i['cClassTrib']);
        self::assertNull($i['gTribSN']);
        self::assertSame([
            'vBC' => '25.00', 'pIBSUF' => '0.1000', 'vIBSUF' => '0.02', 'pIBSMun' => '0.0000', 'vIBSMun' => '0.00',
            'vIBS' => '0.02', 'pCBS' => '0.9000', 'vCBS' => '0.22',
        ], $i['gIBSCBS']);
    }

    public function testVibsESomaDasParcelasExibidas(): void
    {
        // CHANGELOG 1.7.2: base 12,00 com IBS 0,05% + 0,05%: vIBSUF 0.01, vIBSMun 0.01 e vIBS 0.02.
        $r = IbsCbs::regra(['modo' => 'regular', 'aliquotas' => ['ibs_uf' => '0.05', 'ibs_mun' => '0.05', 'cbs' => '8.8']]);
        $i = IbsCbs::calcularItem('12.00', self::INTEGRAL, $r);
        self::assertSame('0.01', $i['gIBSCBS']['vIBSUF']);
        self::assertSame('0.01', $i['gIBSCBS']['vIBSMun']);
        self::assertSame('0.02', $i['gIBSCBS']['vIBS']);
    }

    public function testTotalESomaDosItensExibidos(): void
    {
        // CHANGELOG 1.7.2: dois itens de 14,00 em 2026, vCBS 0.13 cada: total 0.26 (não 0.25).
        $r = IbsCbs::regra(['modo' => 'regular', 'teste_2026' => true, 'aliquotas' => ['ibs_uf' => '0.1', 'ibs_mun' => '0', 'cbs' => '0.9']]);
        $a = IbsCbs::calcularItem('14.00', self::INTEGRAL, $r);
        $b = IbsCbs::calcularItem('14.00', self::INTEGRAL, $r);
        $t = IbsCbs::totais([$a, $b]);
        self::assertSame('0.26', $t['vCBS']);
        self::assertSame('28.00', $t['vBCIBSCBS']);
        self::assertTrue($t['temGIBSCBS']);
        self::assertFalse($t['temGTribSN']);
    }

    public function testAliquotaEfetivaComReducaoQuatroCasas(): void
    {
        // CHANGELOG 1.7.2: base 1.000.000,00, CBS 8,8123% com redução de 60%: pAliqEfet 3.5249 e vCBS 35249.00.
        $r = IbsCbs::regra(['modo' => 'regular', 'aliquotas' => ['ibs_uf' => '0', 'ibs_mun' => '0', 'cbs' => '8.8123']]);
        $i = IbsCbs::calcularItem('1000000.00', ['cst' => '200', 'cclasstrib' => '200034', 'reducao' => ['cbs' => '60']], $r);
        self::assertSame('3.5249', $i['gIBSCBS']['pAliqEfet_cbs']);
        self::assertSame('60.0000', $i['gIBSCBS']['pRedAliq_cbs']);
        self::assertSame('35249.00', $i['gIBSCBS']['vCBS']);
    }

    public function testCst000NaoAceitaReducao(): void
    {
        $r = IbsCbs::regra(['modo' => 'regular', 'aliquotas' => ['ibs_uf' => '0.1', 'ibs_mun' => '0', 'cbs' => '0.9']]);
        $this->expectException(ErroValidacao::class);
        IbsCbs::calcularItem('10.00', ['cst' => '000', 'cclasstrib' => '000001', 'reducao' => ['cbs' => '60']], $r);
    }

    public function testSimplesDentroDoDasUsaGTribSNSemGIBSCBS(): void
    {
        // Mesmo caso do teste no piloto da calculadora do Simples: base 100, 1,25% e 2,75%.
        $r = IbsCbs::regra(['modo' => 'simples', 'simples' => ['p_ibs' => '1.25', 'p_cbs' => '2.75']]);
        $i = IbsCbs::calcularItem('100.00', self::INTEGRAL, $r);
        self::assertNull($i['gIBSCBS']);
        self::assertSame(['vBC' => '100.00', 'pIBSSN' => '1.2500', 'vIBSSN' => '1.25', 'pCBSSN' => '2.7500', 'vCBSSN' => '2.75'], $i['gTribSN']);
        $t = IbsCbs::totais([$i]);
        self::assertTrue($t['temGTribSN']);
        self::assertFalse($t['temGIBSCBS']);
        self::assertSame('1.25', $t['vIBSSN']);
        self::assertSame('2.75', $t['vCBSSN']);
        self::assertSame('100.00', $t['vBCIBSCBS']);
    }

    public function testSimplesComGIBSCBSQuandoConfigurado(): void
    {
        $r = IbsCbs::regra(['modo' => 'simples', 'simples_com_gibscbs' => true,
            'simples' => ['p_ibs' => '0.5', 'p_cbs' => '2'], 'aliquotas' => ['ibs_uf' => '0.05', 'ibs_mun' => '0.05', 'cbs' => '8.8']]);
        $i = IbsCbs::calcularItem('100.00', self::INTEGRAL, $r);
        self::assertNotNull($i['gIBSCBS']);
        self::assertNotNull($i['gTribSN']);
    }

    public function testIsencaoNaoLevaGIBSCBS(): void
    {
        $r = IbsCbs::regra(['modo' => 'regular', 'aliquotas' => ['ibs_uf' => '0.1', 'ibs_mun' => '0', 'cbs' => '0.9']]);
        $i = IbsCbs::calcularItem('10.00', ['cst' => '410', 'cclasstrib' => '410001'], $r);
        self::assertNull($i['gIBSCBS']);
        self::assertSame('410', $i['CST']);
    }

    public function testRegraIncompletaListaTodosOsErros(): void
    {
        try {
            IbsCbs::regra(['modo' => 'simples', 'cativsn' => '77']);
            self::fail('deveria recusar');
        } catch (ErroValidacao $e) {
            self::assertCount(2, $e->erros);
        }
    }

    public function testConferenciaComOBanco(): void
    {
        $r = IbsCbs::regra(['modo' => 'regular', 'teste_2026' => true, 'aliquotas' => ['ibs_uf' => '0.1', 'ibs_mun' => '0', 'cbs' => '0.9']]);
        $i = IbsCbs::calcularItem('12.50', self::INTEGRAL, $r);
        self::assertSame([], IbsCbs::conferir($i, ['vBC' => '12.50', 'vCBS' => '0.11', 'vIBSUF' => '0.01'], 1));
        $erros = IbsCbs::conferir($i, ['vCBS' => '0.12'], 1);
        self::assertCount(1, $erros);
        self::assertStringContainsString('vCBS', $erros[0]);
        self::assertCount(1, IbsCbs::conferir($i, ['vIBSSN' => '0.01'], 1));
    }
}
