<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Testes;

use NFePHP\NFe\Tools;
use PHPUnit\Framework\TestCase;
use SmokeHouse\Fiscal\Sefaz\ServicoSefaz;

/**
 * Revisão do N07: o que a SEFAZ responde ao transmitir vira "rejeitada" SÓ quando ela devolve o protocolo da nota com um cStat de
 * rejeição. Duplicidade (204/539), lote sem protocolo (103, 105…), falha de leitura e qualquer exceção depois de transmitir voltam
 * "sem_resposta": a nota pode estar autorizada, e rejeitada liberaria abandonar a venda e inutilizar um número autorizado.
 */
final class AutorizarRespostaTest extends TestCase
{
    private const NS = 'http://www.portalfiscal.inf.br/nfe';
    private const CHAVE_ANTERIOR = '26261100000000000000650010000048231381933372';
    private const CHAVE_NOVA = '26261100000000000000650010000048231999999990';

    private static function assinado(string $chave = self::CHAVE_NOVA): string
    {
        return '<NFe xmlns="' . self::NS . '"><infNFe Id="NFe' . $chave . '" versao="4.00"><ide><dhEmi>2026-11-30T10:00:00-03:00</dhEmi></ide></infNFe></NFe>';
    }

    /** retEnviNFe/retConsReciNFe com (ou sem) o protocolo da nota. */
    private static function lote(string $cstatLote, ?string $cstatNota = null, string $motivoNota = '', string $chave = self::CHAVE_NOVA, string $recibo = ''): string
    {
        $prot = $cstatNota === null ? '' : '<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><verAplic>SVRS</verAplic><chNFe>' . $chave . '</chNFe>'
            . '<dhRecbto>2026-11-30T10:00:05-03:00</dhRecbto><nProt>126260000000001</nProt><digVal>abc</digVal><cStat>' . $cstatNota . '</cStat>'
            . '<xMotivo>' . $motivoNota . '</xMotivo></infProt></protNFe>';
        $rec = $recibo === '' ? '' : '<infRec><nRec>' . $recibo . '</nRec><tMed>1</tMed></infRec>';
        return '<retEnviNFe versao="4.00" xmlns="' . self::NS . '"><tpAmb>2</tpAmb><verAplic>SVRS</verAplic><cStat>' . $cstatLote . '</cStat>'
            . '<xMotivo>Lote</xMotivo><cUF>26</cUF><dhRecbto>2026-11-30T10:00:05-03:00</dhRecbto>' . $rec . $prot . '</retEnviNFe>';
    }

    private static function consulta(string $cstat, string $chave = self::CHAVE_ANTERIOR): string
    {
        $prot = in_array($cstat, ['100', '150'], true) ? '<protNFe versao="4.00"><infProt><chNFe>' . $chave . '</chNFe><dhRecbto>2026-11-30T09:00:00-03:00</dhRecbto><nProt>126260000000077</nProt><cStat>' . $cstat . '</cStat></infProt></protNFe>' : '';
        return '<retConsSitNFe versao="4.00" xmlns="' . self::NS . '"><tpAmb>2</tpAmb><verAplic>SVRS</verAplic><cStat>' . $cstat . '</cStat><xMotivo>motivo ' . $cstat . '</xMotivo><cUF>26</cUF><chNFe>' . $chave . '</chNFe>' . $prot . '</retConsSitNFe>';
    }

    /** @param callable|string $envio @param callable|string|null $consulta */
    private static function sefaz(object $teste, callable|string $envio, callable|string|null $consulta = null, ?string $recibo = null): array
    {
        $tools = $teste->createMock(Tools::class);
        $tools->method('sefazEnviaLote')->willReturnCallback(is_callable($envio) ? $envio : static fn () => $envio);
        if ($consulta !== null) {
            $tools->method('sefazConsultaChave')->willReturnCallback(is_callable($consulta) ? $consulta : static fn () => $consulta);
        }
        if ($recibo !== null) {
            $tools->method('sefazConsultaRecibo')->willReturn($recibo);
        }
        return [new ServicoSefaz(Apoio::config(['NFE_TRANSMISSAO' => 'homologacao'])), $tools];
    }

    public function testLoteSemProtocoloDaNotaEhSemRespostaNuncaRejeitada(): void
    {
        foreach (['105', '106', '108', '225'] as $cstatLote) {
            [$sefaz, $tools] = self::sefaz($this, self::lote($cstatLote));
            $r = $sefaz->autorizar($tools, self::assinado(), 2);
            self::assertSame('sem_resposta', $r['situacao'], "lote $cstatLote");
            self::assertSame($cstatLote, $r['cstat']);
        }
    }

    public function testLoteRecebido103SemReciboOuComReciboAindaSemProtocoloEhSemResposta(): void
    {
        [$sefaz, $tools] = self::sefaz($this, self::lote('103'));
        self::assertSame('sem_resposta', $sefaz->autorizar($tools, self::assinado(), 2)['situacao']);

        [$sefaz, $tools] = self::sefaz($this, self::lote('103', null, '', self::CHAVE_NOVA, '262000000000001'), null, self::lote('105'));
        self::assertSame('sem_resposta', $sefaz->autorizar($tools, self::assinado(), 2)['situacao']);
    }

    public function testRejeicaoDeVerdadeSoQuandoVemOProtocoloDaNotaComCstatDeRejeicao(): void
    {
        [$sefaz, $tools] = self::sefaz($this, self::lote('104', '778', 'Rejeição: Informado NCM inexistente [nItem:005]'));
        $r = $sefaz->autorizar($tools, self::assinado(), 2);
        self::assertSame('rejeitada', $r['situacao']);
        self::assertSame('778', $r['cstat']);
    }

    public function testExcecaoNoEnvioEhSemResposta(): void
    {
        [$sefaz, $tools] = self::sefaz($this, static function (): never {
            throw new \RuntimeException('cURL error 28: Operation timed out');
        });
        $r = $sefaz->autorizar($tools, self::assinado(), 2);
        self::assertSame('sem_resposta', $r['situacao']);
        self::assertStringContainsString('timed out', $r['motivo']);
    }

    public function testRespostaIlegivelEhSemRespostaNaoExcecao(): void
    {
        [$sefaz, $tools] = self::sefaz($this, 'isto não é XML');
        self::assertSame('sem_resposta', $sefaz->autorizar($tools, self::assinado(), 2)['situacao']);
    }

    public function testSefazAutorizouMasOProcNfeNaoMontouEhSemRespostaComOCstatEOProtocolo(): void
    {
        // XML "assinado" falso: o Complements recusa juntar o protocolo. A SEFAZ disse 100: a Edge Function consulta e recupera.
        [$sefaz, $tools] = self::sefaz($this, self::lote('104', '100', 'Autorizado o uso da NF-e'));
        $r = $sefaz->autorizar($tools, self::assinado(), 2);
        self::assertSame('sem_resposta', $r['situacao']);
        self::assertSame('100', $r['cstat']);
        self::assertSame('126260000000001', $r['protocolo']);
    }

    public function test539LeAChaveDoMotivoEConsultaEssaChave(): void
    {
        $motivo = 'Rejeição: Duplicidade de NF-e, com diferença na Chave de Acesso [chNFe:' . self::CHAVE_ANTERIOR . '][nProt:126260000000077]';
        $consultadas = [];
        [$sefaz, $tools] = self::sefaz($this, self::lote('104', '539', $motivo), static function (string $chave) use (&$consultadas): string {
            $consultadas[] = $chave;
            return self::consulta('100', $chave);
        });
        $r = $sefaz->autorizar($tools, self::assinado(), 2);
        self::assertSame([self::CHAVE_ANTERIOR], $consultadas, 'consulta a chave do xMotivo, não a do XML novo');
        self::assertSame('ja_autorizada', $r['situacao']);
        self::assertSame(self::CHAVE_ANTERIOR, $r['chave_autorizada']);
        self::assertSame('126260000000077', $r['protocolo']);
    }

    public function testDuplicidadeQueNaoEhAutorizadaNuncaVoltaRejeitada(): void
    {
        $motivo539 = 'Rejeição: Duplicidade de NF-e, com diferença na Chave de Acesso [chNFe:' . self::CHAVE_ANTERIOR . '][nProt:1]';
        foreach (['217', '101', '110', '999'] as $cstatConsulta) {
            foreach ([['539', $motivo539], ['204', 'Rejeição: Duplicidade de NF-e [nProt:1]']] as [$cstat, $motivo]) {
                [$sefaz, $tools] = self::sefaz($this, self::lote('104', $cstat, $motivo), self::consulta($cstatConsulta));
                $r = $sefaz->autorizar($tools, self::assinado(), 2);
                self::assertSame('sem_resposta', $r['situacao'], "$cstat com consulta $cstatConsulta");
                self::assertSame($cstat, $r['cstat']);
                self::assertSame($cstatConsulta, $r['duplicidade']['cstat']);
            }
        }
    }

    public function testDuplicidadeComConsultaSemRespostaOuSemChaveNoMotivoEhSemResposta(): void
    {
        $motivo539 = 'Rejeição: Duplicidade de NF-e, com diferença na Chave de Acesso [chNFe:' . self::CHAVE_ANTERIOR . ']';
        [$sefaz, $tools] = self::sefaz($this, self::lote('104', '539', $motivo539), static function (): never {
            throw new \RuntimeException('timeout na consulta');
        });
        self::assertSame('sem_resposta', $sefaz->autorizar($tools, self::assinado(), 2)['situacao']);

        [$sefaz, $tools] = self::sefaz($this, self::lote('104', '539', 'Rejeição: Duplicidade de NF-e, com diferença na Chave de Acesso'));
        self::assertSame('sem_resposta', $sefaz->autorizar($tools, self::assinado(), 2)['situacao']);
    }

    public function testChaveMalformadaNoMotivoDepoisDeTransmitirNaoViraExcecao(): void
    {
        // 44 dígitos que não são de NFC-e (modelo 55): o conferirChave da consulta lança. Depois de transmitir isso não pode sair.
        $chave55 = '26261100000000000000550010000048231381933372';
        [$sefaz, $tools] = self::sefaz($this, self::lote('104', '539', 'Duplicidade [chNFe:' . $chave55 . ']'), self::consulta('100'));
        self::assertSame('sem_resposta', $sefaz->autorizar($tools, self::assinado(), 2)['situacao']);
    }

    public function testConsulta100DaMesmaChaveComOutroXmlEhJaAutorizada(): void
    {
        // 204 (mesma chave) mas o XML desta tentativa não casa com o protocolo (digest diferente): o que vale é o XML da tentativa anterior.
        [$sefaz, $tools] = self::sefaz($this, self::lote('104', '204', 'Duplicidade de NF-e [nProt:1]'), self::consulta('100', self::CHAVE_NOVA));
        $r = $sefaz->autorizar($tools, self::assinado(), 2);
        self::assertSame('ja_autorizada', $r['situacao']);
        self::assertSame(self::CHAVE_NOVA, $r['chave_autorizada']);
    }
}
