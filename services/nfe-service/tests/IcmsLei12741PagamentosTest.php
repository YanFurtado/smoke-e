<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Testes;

use PHPUnit\Framework\TestCase;
use SmokeHouse\Fiscal\Tributos\Icms;
use SmokeHouse\Fiscal\Tributos\Lei12741;
use SmokeHouse\Fiscal\Nfce\Pagamentos;

/** FS-03 (pagamentos), FS-04 (tabaco e ST, P5 provisória) e FS-05 (Lei 12.741). */
final class IcmsLei12741PagamentosTest extends TestCase
{
    /** @return array<string,mixed> */
    private static function item(array $mudar = []): array
    {
        return array_replace_recursive([
            'descricao' => 'CIGARRO FICTICIO', 'ncm' => '24022000', 'cest' => '0400100', 'cfop' => '5405',
            'icms' => ['origem' => 0, 'csosn' => '500', 'st_retido' => null],
        ], $mudar);
    }

    public function testPadraoP5(): void
    {
        self::assertSame('500', Icms::padraoP5('2402.20.00')['csosn']);
        self::assertSame('5405', Icms::padraoP5('24031900')['cfop']);
        self::assertTrue(Icms::padraoP5('24031900')['exige_cest']);
        self::assertSame(['csosn' => '102', 'cfop' => '5102', 'exige_cest' => false, 'provisorio' => true], Icms::padraoP5('96131000'));
    }

    public function testTabacoCom500Passa(): void
    {
        self::assertSame([], Icms::validar(self::item(), 1, false));
    }

    public function testCsosn500ExigeCfop5405ECest(): void
    {
        $erros = Icms::validar(self::item(['cfop' => '5102', 'cest' => null]), 1, false);
        self::assertCount(3, $erros); // CEST do tabaco, CFOP do 500, CEST do 500
    }

    public function testCfop5405SemSt(): void
    {
        $erros = Icms::validar(self::item(['ncm' => '48131000', 'cest' => null, 'icms' => ['csosn' => '102']]), 2, false);
        self::assertCount(1, $erros);
        self::assertStringContainsString('5405', $erros[0]);
    }

    public function testStRetidoObrigatorioQuandoALojaExige(): void
    {
        self::assertCount(1, Icms::validar(self::item(), 1, true));
        $ok = self::item(['icms' => ['st_retido' => ['vBCSTRet' => '11.00', 'pST' => '20.5', 'vICMSSTRet' => '2.26']]]);
        self::assertSame([], Icms::validar($ok, 1, true));
        $std = Icms::std($ok, 1);
        self::assertSame('11.00', $std->vBCSTRet);
        self::assertSame('20.5000', $std->pST);
        self::assertSame('2.26', $std->vICMSSTRet);
    }

    public function testCsosnDeSubstitutoRecusado(): void
    {
        self::assertNotEmpty(Icms::validar(self::item(['icms' => ['csosn' => '202']]), 1, false));
    }

    public function testTabacoSemStViraAvisoNaoErro(): void
    {
        $item = self::item(['cfop' => '5102', 'icms' => ['csosn' => '102']]);
        self::assertCount(1, Icms::avisos($item, 1));
    }

    public function testStRetidoPorQuantidade(): void
    {
        $st = Icms::stRetidoPorQuantidade(['vBCSTRet_unit' => '5.5', 'pST' => '20.5', 'vICMSSTRet_unit' => '1.1275'], '3');
        self::assertSame(['vBCSTRet' => '16.50', 'pST' => '20.5000', 'vICMSSTRet' => '3.38'], $st);
    }

    public function testLei12741(): void
    {
        $a = Lei12741::item('12.50', ['federal' => '10', 'estadual' => '25', 'municipal' => '0']);
        self::assertSame(['federal' => '1.25', 'estadual' => '3.12', 'municipal' => '0.00', 'total' => '4.37'], $a);
        $b = Lei12741::item('7.00', ['federal' => '10', 'estadual' => '18', 'municipal' => '0']);
        $t = Lei12741::totais([$a, $b, null]);
        self::assertSame('6.33', $t['total']);
        self::assertSame(
            'Trib aprox R$ 1,95 Federal, R$ 4,38 Estadual e R$ 0,00 Municipal. Fonte: IBPT 26.2.A',
            Lei12741::texto($t, '26.2.A')
        );
        self::assertNull(Lei12741::item('10.00', null));
    }

    public function testPixMaisDinheiroComTroco(): void
    {
        $r = Pagamentos::montar([
            ['tpag' => '17', 'valor' => '10.00'],
            ['tpag' => '1', 'valor' => 10],
        ], '0.50', '19.50');
        self::assertSame([], $r['erros']);
        self::assertSame('0.50', $r['vTroco']);
        self::assertCount(2, $r['detPag']);
        self::assertSame(2, $r['detPag'][0]->tpIntegra); // PIX leva card (NT 2025.001)
        self::assertSame('01', $r['detPag'][1]->tPag);
        self::assertFalse(isset($r['detPag'][1]->tpIntegra));
    }

    public function testTrocoErradoOuPagamentoCurto(): void
    {
        self::assertNotEmpty(Pagamentos::montar([['tpag' => '01', 'valor' => '20']], '0.00', '19.50')['erros']);
        self::assertNotEmpty(Pagamentos::montar([['tpag' => '01', 'valor' => '10']], '0', '19.50')['erros']);
    }

    public function testTefExigeCredenciadoraEAutorizacao(): void
    {
        $r = Pagamentos::montar([['tpag' => '03', 'valor' => '19.50', 'cartao' => ['tp_integra' => 1]]], '0', '19.50');
        self::assertCount(1, $r['erros']);
        $ok = Pagamentos::montar([['tpag' => '03', 'valor' => '19.50', 'cartao' => [
            'tp_integra' => 1, 'cnpj_credenciadora' => '01.027.058/0001-91', 'bandeira' => '1', 'autorizacao' => 'A1B2C3',
        ]]], '0', '19.50');
        self::assertSame([], $ok['erros']);
        self::assertSame('01027058000191', $ok['detPag'][0]->CNPJ);
        self::assertSame('01', $ok['detPag'][0]->tBand);
        self::assertNull($ok['vTroco']);
    }

    public function testBoletoEOutrosSemDescricaoRecusados(): void
    {
        self::assertNotEmpty(Pagamentos::montar([['tpag' => '15', 'valor' => '19.50']], '0', '19.50')['erros']);
        self::assertNotEmpty(Pagamentos::montar([['tpag' => '99', 'valor' => '19.50']], '0', '19.50')['erros']);
    }
}
