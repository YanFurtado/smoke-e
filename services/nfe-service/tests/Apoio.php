<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Testes;

use SmokeHouse\Fiscal\Config;

/** Ambiente e dados fictícios dos testes. Nenhum segredo real. */
final class Apoio
{
    public const TOKEN = 'token-de-teste-com-mais-de-32-caracteres-0123456789';

    /** @param array<string,string> $extra */
    public static function config(array $extra = []): Config
    {
        return Config::doAmbiente($extra + [
            'NFE_SERVICE_TOKEN' => self::TOKEN,
            'NFE_CERT_CHAVE' => base64_encode(str_repeat("\x2a", 32)),
            'NFE_TRANSMISSAO' => 'desligada',
            'NFE_RESP_TEC_CNPJ' => '11444777000161',
            'NFE_RESP_TEC_CONTATO' => 'RESPONSAVEL FICTICIO',
            'NFE_RESP_TEC_EMAIL' => 'contato@exemplo.com',
            'NFE_RESP_TEC_FONE' => '87999999999',
            'NFE_DIR_SEGREDOS' => sys_get_temp_dir(),
        ]);
    }

    /** @return array<string,mixed> */
    public static function payload(string $nome): array
    {
        $json = file_get_contents(__DIR__ . "/fixtures/$nome.json");
        return json_decode((string) $json, true, flags: JSON_THROW_ON_ERROR);
    }

    /**
     * Certificado autoassinado gerado na hora (como o dryrun do erp-system), com o CNPJ fictício no CN.
     *
     * @return array{pfx:string, senha:string}
     */
    public static function certificado(): array
    {
        $chave = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        $csr = openssl_csr_new(['commonName' => 'EMPRESA FICTICIA LTDA:11222333000181', 'countryName' => 'BR'], $chave);
        $x509 = openssl_csr_sign($csr, null, $chave, 1);
        $pfx = '';
        openssl_pkcs12_export($x509, $pfx, $chave, '123456');
        return ['pfx' => $pfx, 'senha' => '123456'];
    }
}
