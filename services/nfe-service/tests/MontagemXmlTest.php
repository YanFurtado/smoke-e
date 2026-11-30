<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Testes;

use DOMDocument;
use DOMXPath;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use SmokeHouse\Fiscal\Aplicacao;
use SmokeHouse\Fiscal\ErroValidacao;
use SmokeHouse\Fiscal\Nfce\MontadorNfce;
use SmokeHouse\Fiscal\Nfce\Payload;
use SmokeHouse\Fiscal\Sefaz\ServicoSefaz;
use SmokeHouse\Fiscal\Segredos\Cofre;

/**
 * Teste de montagem do XML: monta com a sped-nfe (PL_010h) a partir do payload fixo, compara os
 * grupos fiscais com o XML de referência (tests/fixtures/*.xml, já validado no XSD PL_010h v1.03
 * com xmllint e, o de 2026, no /xml/validate?tipo=nfce&subtipo=nota da calculadora da Receita) e
 * assina com um certificado autoassinado: a assinatura da lib valida o XML no XSD.
 */
final class MontagemXmlTest extends TestCase
{
    /** @return iterable<array{string,string}> */
    public static function casos(): iterable
    {
        yield 'teste 2026 (gIBSCBS, sem cAtivSN)' => ['payload-nfce-regular-2026', 'nfce-regular-2026.xml'];
        yield 'Simples dentro do DAS 2027 (gTribSN, cAtivSN)' => ['payload-nfce-simples-2027', 'nfce-simples-2027.xml'];
    }

    #[DataProvider('casos')]
    public function testGruposIguaisAoXmlDeReferencia(string $payload, string $referencia): void
    {
        $m = (new MontadorNfce(Apoio::config()))->montar(Payload::validar(Apoio::payload($payload)));
        $gerado = self::xpath($m['xml']);
        $ref = self::xpath((string) file_get_contents(__DIR__ . "/fixtures/$referencia"));

        foreach ([1, 2] as $n) {
            foreach (['imposto/IBSCBS', 'imposto/ICMS', 'imposto/vTotTrib', 'prod/cAtivSN', 'prod/vProd', 'prod/vDesc', 'prod/CEST', 'prod/CFOP'] as $caminho) {
                self::assertSame(
                    self::c14n($ref, "//nfe:det[@nItem='$n']/nfe:" . str_replace('/', '/nfe:', $caminho)),
                    self::c14n($gerado, "//nfe:det[@nItem='$n']/nfe:" . str_replace('/', '/nfe:', $caminho)),
                    "item $n, $caminho"
                );
            }
        }
        foreach (['vBCIBSCBS', 'gIBS/vIBS', 'gIBS/gIBSUF/vIBSUF', 'gIBS/gIBSMun/vIBSMun', 'gCBS/vCBS', 'gTribSN'] as $caminho) {
            self::assertSame(
                self::c14n($ref, '//nfe:IBSCBSTot/nfe:' . str_replace('/', '/nfe:', $caminho)),
                self::c14n($gerado, '//nfe:IBSCBSTot/nfe:' . str_replace('/', '/nfe:', $caminho)),
                "IBSCBSTot/$caminho"
            );
        }
        foreach (['//nfe:ICMSTot/nfe:vNF', '//nfe:ICMSTot/nfe:vTotTrib', '//nfe:ICMSTot/nfe:vDesc', '//nfe:pag', '//nfe:infCpl', '//nfe:ide/nfe:serie', '//nfe:ide/nfe:mod', '//nfe:emit/nfe:CRT', '//nfe:emit/nfe:tpRegimeIBSCBS', '//nfe:infRespTec'] as $x) {
            self::assertSame(self::c14n($ref, $x), self::c14n($gerado, $x), $x);
        }
        self::assertSame(44, strlen($m['chave']));
        self::assertSame('19.50', $m['vNF']);
    }

    #[DataProvider('casos')]
    public function testAssinaEValidaNoXsd(string $payload, string $referencia): void
    {
        $cfg = Apoio::config();
        $p = Payload::validar(Apoio::payload($payload));
        $m = (new MontadorNfce($cfg))->montar($p);
        $cert = Apoio::certificado();
        $sefaz = new ServicoSefaz($cfg);
        $tools = $sefaz->tools($p['emitente'], 2, ['pfx' => $cert['pfx'], 'senha' => $cert['senha'], 'csc' => null, 'csc_id' => null]);
        $assinado = $sefaz->assinar($tools, $m['xml']); // lança se o XSD recusar
        self::assertStringContainsString('<Signature', $assinado);
        self::assertStringContainsString('<infNFeSupl>', $assinado, 'QR Code da NFC-e');
        self::assertSame($m['chave'], ServicoSefaz::chaveDoXml($assinado));
    }

    public function testSerieDoTerminalEContingencia(): void
    {
        $req = Apoio::payload('payload-nfce-regular-2026');
        $req['nota']['serie'] = 2; // Terminal 02 (P8)
        $req['nota']['numero'] = 57;
        $req['nota']['contingencia'] = ['desde' => '2026-11-30T09:58:00-03:00', 'motivo' => 'Sem resposta da SEFAZ no ponto de venda'];
        $x = self::xpath((new MontadorNfce(Apoio::config()))->montar(Payload::validar($req))['xml']);
        self::assertSame('2', $x->evaluate('string(//nfe:ide/nfe:serie)'));
        self::assertSame('57', $x->evaluate('string(//nfe:ide/nfe:nNF)'));
        self::assertSame('9', $x->evaluate('string(//nfe:ide/nfe:tpEmis)'));
        self::assertSame('2026-11-30T09:58:00-03:00', $x->evaluate('string(//nfe:ide/nfe:dhCont)'));
    }

    public function testNaoInformarNaoTemGrupoNemTotal(): void
    {
        $req = Apoio::payload('payload-nfce-regular-2026');
        $req['ibscbs'] = ['modo' => 'nao_informar'];
        unset($req['itens'][0]['ibscbs']['conferir']);
        $x = self::xpath((new MontadorNfce(Apoio::config()))->montar(Payload::validar($req))['xml']);
        self::assertSame(0.0, $x->evaluate('count(//nfe:IBSCBS)'));
        self::assertSame(0.0, $x->evaluate('count(//nfe:IBSCBSTot)'));
        self::assertSame(0.0, $x->evaluate('count(//nfe:cAtivSN)'));
    }

    public function testPorForaDe2027LevaTpRegime(): void
    {
        $req = Apoio::payload('payload-nfce-regular-2026');
        $req['ibscbs']['teste_2026'] = false;
        $req['ibscbs']['aliquotas'] = ['ibs_uf' => '0.05', 'ibs_mun' => '0.05', 'cbs' => '8.8'];
        unset($req['itens'][0]['ibscbs']['conferir']);
        $x = self::xpath((new MontadorNfce(Apoio::config()))->montar(Payload::validar($req))['xml']);
        self::assertSame('1', $x->evaluate('string(//nfe:emit/nfe:tpRegimeIBSCBS)'));
        self::assertSame(2.0, $x->evaluate('count(//nfe:cAtivSN)'));
    }

    public function testDivergenciaComOBancoBloqueia(): void
    {
        $req = Apoio::payload('payload-nfce-regular-2026');
        $req['itens'][0]['ibscbs']['conferir']['vCBS'] = '0.12';
        $this->expectException(ErroValidacao::class);
        (new MontadorNfce(Apoio::config()))->montar(Payload::validar($req));
    }

    public function testCadastroErradoVoltaListaCompleta(): void
    {
        $req = Apoio::payload('payload-nfce-regular-2026');
        $req['itens'][0]['cest'] = null;
        $req['itens'][1]['ncm'] = '123';
        try {
            (new MontadorNfce(Apoio::config()))->montar(Payload::validar($req));
            self::fail('deveria recusar');
        } catch (ErroValidacao $e) {
            self::assertNotEmpty($e->erros);
            self::assertStringContainsString('NCM', implode(' ', $e->erros));
        }
    }

    public function testRotasDoServico(): void
    {
        $app = new Aplicacao(Apoio::config());
        self::assertSame(200, $app->tratar('GET', '/healthz', null, '')[0]);
        self::assertSame(401, $app->tratar('POST', '/v1/nfce/montar', 'Bearer errado', '{}')[0]);
        $auth = 'Bearer ' . Apoio::TOKEN;
        self::assertSame(404, $app->tratar('POST', '/v1/nada', $auth, '{}')[0]);
        self::assertSame(422, $app->tratar('POST', '/v1/nfce/montar', $auth, '{}')[0]);

        [$st, $r] = $app->tratar('POST', '/v1/nfce/montar', $auth, (string) json_encode(Apoio::payload('payload-nfce-regular-2026')));
        self::assertSame(200, $st);
        self::assertSame('montada', $r['situacao']);
        self::assertFalse($r['assinada']);
        self::assertSame('0.17', $r['ibscbs']['vCBS']);
        self::assertSame('6.33', $r['tributos_aprox']['total']);

        // Emitir com a transmissão desligada (padrão): recusa antes de abrir qualquer certificado.
        [$st, $r] = $app->tratar('POST', '/v1/nfce/emitir', $auth, (string) json_encode(Apoio::payload('payload-nfce-regular-2026')));
        self::assertSame(422, $st);
        self::assertStringContainsString('desligada', implode(' ', $r['erros']));

        // Cifrar devolve só o cifrado.
        [$st, $r] = $app->tratar('POST', '/v1/segredos/cifrar', $auth, (string) json_encode(['loja' => 'PNZ', 'proposito' => Cofre::CSC, 'valor' => 'CSC-FICTICIO']));
        self::assertSame(200, $st);
        self::assertStringStartsWith('v1:', $r['cifrado']);
    }

    private static function xpath(string $xml): DOMXPath
    {
        $d = new DOMDocument();
        $d->preserveWhiteSpace = false;
        $d->loadXML($xml);
        $x = new DOMXPath($d);
        $x->registerNamespace('nfe', 'http://www.portalfiscal.inf.br/nfe');
        return $x;
    }

    private static function c14n(DOMXPath $x, string $caminho): ?string
    {
        $n = $x->query($caminho)?->item(0);
        return $n?->C14N();
    }
}
