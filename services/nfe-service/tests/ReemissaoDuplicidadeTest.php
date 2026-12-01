<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Testes;

use PHPUnit\Framework\TestCase;
use SmokeHouse\Fiscal\ErroValidacao;
use SmokeHouse\Fiscal\Nfce\MontadorNfce;
use SmokeHouse\Fiscal\Nfce\Payload;
use SmokeHouse\Fiscal\Sefaz\ServicoSefaz;

/**
 * Reemissão do mesmo número (P15) e duplicidade (cStat 204 e 539): a chave não pode mudar a cada tentativa,
 * e a chave que a SEFAZ já conhece sai do xMotivo do 539.
 */
final class ReemissaoDuplicidadeTest extends TestCase
{
    /** @return array<string,mixed> */
    private static function req(): array
    {
        $req = Apoio::payload('payload-nfce-regular-2026');
        $req['nota']['dh_emi'] = '2026-11-30T10:00:00-03:00';
        unset($req['nota']['cnf']);
        return $req;
    }

    public function testReemissaoComOCnfAnteriorGeraAMesmaChave(): void
    {
        $cfg = Apoio::config();
        $primeira = (new MontadorNfce($cfg))->montar(Payload::validar(self::req()))['chave'];
        $req = self::req();
        $req['nota']['cnf'] = substr($primeira, 35, 8);
        $segunda = (new MontadorNfce($cfg))->montar(Payload::validar($req))['chave'];
        self::assertSame($primeira, $segunda);
    }

    public function testSemCnfCadaMontagemSorteiaUmaChave(): void
    {
        $cfg = Apoio::config();
        $chaves = [];
        for ($i = 0; $i < 5; $i++) {
            $chaves[] = (new MontadorNfce($cfg))->montar(Payload::validar(self::req()))['chave'];
        }
        self::assertGreaterThan(1, count(array_unique($chaves)), 'sem cnf o cNF é sorteado (é por isso que a reemissão precisa mandá-lo)');
    }

    public function testCnfInvalidoOuIgualAoNumeroERecusado(): void
    {
        foreach (['abc', '1234567', '123456789'] as $ruim) {
            $req = self::req();
            $req['nota']['cnf'] = $ruim;
            try {
                Payload::validar($req);
                self::fail("nota.cnf $ruim devia ser recusado");
            } catch (ErroValidacao $e) {
                self::assertStringContainsString('nota.cnf', implode(' ', $e->erros));
            }
        }
        $req = self::req();
        $req['nota']['cnf'] = str_pad((string) $req['nota']['numero'], 8, '0', STR_PAD_LEFT);
        $this->expectException(ErroValidacao::class);
        Payload::validar($req);
    }

    public function testChaveDoMotivoDo539(): void
    {
        $chave = '26261100000000000000650010000048241381933372';
        self::assertSame($chave, ServicoSefaz::chaveDoMotivo("Rejeição: Duplicidade de NF-e, com diferença na Chave de Acesso [chNFe:$chave][nProt:126260000000001]"));
        self::assertSame($chave, ServicoSefaz::chaveDoMotivo("Duplicidade de NF-e, com diferença na Chave de Acesso [chNFe: $chave]"));
        self::assertNull(ServicoSefaz::chaveDoMotivo('Rejeição: Duplicidade de NF-e, com diferença na Chave de Acesso'));
        self::assertNull(ServicoSefaz::chaveDoMotivo('[chNFe:123]'));
    }
}
