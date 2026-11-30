<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Testes;

use PHPUnit\Framework\TestCase;
use SmokeHouse\Fiscal\Config;
use SmokeHouse\Fiscal\ConfigInvalida;
use SmokeHouse\Fiscal\ErroValidacao;
use SmokeHouse\Fiscal\Segredos\Cofre;
use SmokeHouse\Fiscal\Segredos\Credenciais;

/** FS-01: chave do cofre definida na instalação, segredos só cifrados, guarda de ambiente. */
final class CofreConfigTest extends TestCase
{
    public function testCifraEDecifra(): void
    {
        $cofre = new Cofre(Apoio::config()->chaveCofre);
        $c = $cofre->cifrar('senha-do-pfx', Cofre::SENHA_CERTIFICADO, 'PNZ');
        self::assertStringStartsWith('v1:', $c);
        self::assertStringNotContainsString('senha-do-pfx', $c);
        self::assertSame('senha-do-pfx', $cofre->decifrar($c, Cofre::SENHA_CERTIFICADO, 'PNZ'));
        self::assertNotSame($c, $cofre->cifrar('senha-do-pfx', Cofre::SENHA_CERTIFICADO, 'PNZ'), 'nonce novo a cada vez');
    }

    public function testCifradoDeUmaLojaNaoAbreEmOutraNemComoCsc(): void
    {
        $cofre = new Cofre(Apoio::config()->chaveCofre);
        $c = $cofre->cifrar('segredo', Cofre::SENHA_CERTIFICADO, 'PNZ');
        foreach ([[Cofre::SENHA_CERTIFICADO, 'LEM'], [Cofre::CSC, 'PNZ']] as [$prop, $loja]) {
            try {
                $cofre->decifrar($c, $prop, $loja);
                self::fail('não deveria abrir');
            } catch (ErroValidacao $e) {
                self::assertStringNotContainsString('segredo', implode(' ', $e->erros));
            }
        }
    }

    public function testOutraChaveNaoAbre(): void
    {
        $c = (new Cofre(str_repeat("\x2a", 32)))->cifrar('x', Cofre::CSC, 'PNZ');
        $this->expectException(ErroValidacao::class);
        (new Cofre(str_repeat("\x2b", 32)))->decifrar($c, Cofre::CSC, 'PNZ');
    }

    public function testConfigRecusaValoresDeExemploESemChave(): void
    {
        try {
            Config::doAmbiente(['NFE_SERVICE_TOKEN' => 'troque-por-um-token-longo-e-aleatorio', 'NFE_CERT_CHAVE' => 'troque-por-32-bytes-em-base64']);
            self::fail('deveria recusar');
        } catch (ConfigInvalida $e) {
            self::assertCount(2, $e->erros);
            self::assertStringNotContainsString('troque-por', $e->getMessage());
        }
        $this->expectException(ConfigInvalida::class);
        Config::doAmbiente(['NFE_SERVICE_TOKEN' => Apoio::TOKEN, 'NFE_CERT_CHAVE' => base64_encode(str_repeat("\0", 32))]);
    }

    public function testTransmissaoDesligadaPorPadraoEProducaoBloqueada(): void
    {
        $c = Apoio::config();
        self::assertSame('desligada', $c->transmissao);
        self::assertFalse($c->transmissaoLigada(2));
        $h = Apoio::config(['NFE_TRANSMISSAO' => 'homologacao']);
        self::assertTrue($h->transmissaoLigada(2));
        self::assertFalse($h->transmissaoLigada(1), 'produção só com NFE_TRANSMISSAO=producao');
    }

    public function testCredenciaisNuncaAceitamSenhaEmTextoClaro(): void
    {
        $cfg = Apoio::config();
        $cred = new Credenciais(new Cofre($cfg->chaveCofre), $cfg->diretorioSegredos);
        $this->expectException(ErroValidacao::class);
        $cred->resolver(['certificado' => ['pfx_base64' => base64_encode('x'), 'senha' => '123456']], 'PNZ');
    }

    public function testCredenciaisDaRequisicao(): void
    {
        $cfg = Apoio::config();
        $cofre = new Cofre($cfg->chaveCofre);
        $r = (new Credenciais($cofre, $cfg->diretorioSegredos))->resolver([
            'certificado' => ['pfx_base64' => base64_encode('PFX'), 'senha_cifrada' => $cofre->cifrar('123456', Cofre::SENHA_CERTIFICADO, 'LEM')],
            'csc' => ['id' => '000001', 'cifrado' => $cofre->cifrar('CSC-FICTICIO', Cofre::CSC, 'LEM')],
        ], 'LEM');
        self::assertSame(['pfx' => 'PFX', 'senha' => '123456', 'csc' => 'CSC-FICTICIO', 'csc_id' => '000001'], $r);
    }

    public function testLojaComCaminhoNaoPassa(): void
    {
        $cfg = Apoio::config();
        $this->expectException(ErroValidacao::class);
        (new Credenciais(new Cofre($cfg->chaveCofre), $cfg->diretorioSegredos))->resolver(['certificado' => ['origem' => 'local']], '../x');
    }
}
