<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal;

/**
 * Configuração do serviço, lida do ambiente do contêiner. Nada de segredo no repositório:
 * token, chave do cofre e responsável técnico chegam por variável (ou arquivo de secret do
 * Docker, sufixo _FILE). O serviço se recusa a subir com valor de exemplo.
 */
final class Config
{
    /** Valores do .env.example: se aparecerem em produção, alguém copiou o exemplo. */
    private const VALORES_DE_EXEMPLO = [
        'troque-por-um-token-longo-e-aleatorio',
        'troque-por-32-bytes-em-base64',
        'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    ];

    public const TRANSMISSAO_DESLIGADA = 'desligada';
    public const TRANSMISSAO_HOMOLOGACAO = 'homologacao';
    public const TRANSMISSAO_PRODUCAO = 'producao';

    /**
     * @param array{cnpj:string, contato:string, email:string, fone:string, csrt:?string, id_csrt:?string}|null $respTec
     */
    private function __construct(
        public readonly string $token,
        public readonly string $chaveCofre,
        public readonly string $transmissao,
        public readonly ?array $respTec,
        public readonly string $diretorioSegredos,
        public readonly string $verProc,
        public readonly int $timeoutSefaz,
    ) {
    }

    /**
     * @param array<string,string|false> $env normalmente getenv()
     */
    public static function doAmbiente(array $env): self
    {
        $ler = static function (string $nome) use ($env): string {
            $arquivo = $env[$nome . '_FILE'] ?? false;
            if (is_string($arquivo) && $arquivo !== '') {
                $conteudo = @file_get_contents($arquivo);
                return $conteudo === false ? '' : trim($conteudo);
            }
            $v = $env[$nome] ?? false;
            return is_string($v) ? trim($v) : '';
        };

        $erros = [];
        $token = $ler('NFE_SERVICE_TOKEN');
        if (strlen($token) < 32 || in_array($token, self::VALORES_DE_EXEMPLO, true)) {
            $erros[] = 'NFE_SERVICE_TOKEN ausente, curto (mínimo 32 caracteres) ou com o valor de exemplo';
        }

        $chaveB64 = $ler('NFE_CERT_CHAVE');
        $chave = base64_decode($chaveB64, true);
        if ($chave === false || strlen($chave) !== SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_KEYBYTES
            || in_array($chaveB64, self::VALORES_DE_EXEMPLO, true) || trim($chave, "\0") === '') {
            // FS-01: "chave de cripto do certificado definida na instalação (nunca a padrão)".
            $erros[] = 'NFE_CERT_CHAVE tem de ser 32 bytes aleatórios em base64, gerados na instalação (openssl rand -base64 32)';
            $chave = '';
        }

        $transmissao = $ler('NFE_TRANSMISSAO') ?: self::TRANSMISSAO_DESLIGADA;
        if (!in_array($transmissao, [self::TRANSMISSAO_DESLIGADA, self::TRANSMISSAO_HOMOLOGACAO, self::TRANSMISSAO_PRODUCAO], true)) {
            $erros[] = 'NFE_TRANSMISSAO deve ser desligada, homologacao ou producao';
        }

        $respTec = null;
        $rtCnpj = preg_replace('/\D/', '', $ler('NFE_RESP_TEC_CNPJ')) ?? '';
        if ($rtCnpj !== '') {
            $respTec = [
                'cnpj' => $rtCnpj,
                'contato' => mb_substr($ler('NFE_RESP_TEC_CONTATO'), 0, 60),
                'email' => mb_substr($ler('NFE_RESP_TEC_EMAIL'), 0, 60),
                'fone' => preg_replace('/\D/', '', $ler('NFE_RESP_TEC_FONE')) ?? '',
                'csrt' => $ler('NFE_RESP_TEC_CSRT') ?: null,
                'id_csrt' => $ler('NFE_RESP_TEC_CSRT_ID') ?: null,
            ];
            if (strlen($rtCnpj) !== 14 || $respTec['contato'] === '' || $respTec['email'] === '' || strlen($respTec['fone']) < 10) {
                $erros[] = 'NFE_RESP_TEC_*: CNPJ (14 dígitos), contato, e-mail e telefone do responsável técnico';
            }
        }

        $timeout = (int) ($ler('NFE_TIMEOUT_SEFAZ') ?: '20');
        if ($timeout < 5 || $timeout > 120) {
            $erros[] = 'NFE_TIMEOUT_SEFAZ entre 5 e 120 segundos';
        }

        if ($erros) {
            throw new ConfigInvalida($erros);
        }

        return new self(
            token: $token,
            chaveCofre: $chave,
            transmissao: $transmissao,
            respTec: $respTec,
            diretorioSegredos: rtrim($ler('NFE_DIR_SEGREDOS') ?: '/run/secrets', '/'),
            verProc: mb_substr($ler('NFE_VER_PROC') ?: 'smokehouse-pdv 0.1', 0, 20),
            timeoutSefaz: $timeout,
        );
    }

    /**
     * Guarda de ambiente: só homologação até o contador aprovar (pedido explícito para produção).
     * Lança se a transmissão para este ambiente não estiver ligada no contêiner.
     */
    public function exigirTransmissao(int $ambiente): void
    {
        if ($this->transmissao === self::TRANSMISSAO_DESLIGADA) {
            throw new ErroValidacao(['transmissão à SEFAZ desligada neste serviço (NFE_TRANSMISSAO=desligada): use /v1/nfce/montar']);
        }
        if ($ambiente === 1 && $this->transmissao !== self::TRANSMISSAO_PRODUCAO) {
            throw new ErroValidacao(['produção bloqueada: este serviço só transmite em homologação (NFE_TRANSMISSAO=homologacao)']);
        }
        if ($ambiente !== 1 && $ambiente !== 2) {
            throw new ErroValidacao(['ambiente deve ser 1 (produção) ou 2 (homologação)']);
        }
    }

    public function transmissaoLigada(int $ambiente): bool
    {
        try {
            $this->exigirTransmissao($ambiente);
            return true;
        } catch (ErroValidacao) {
            return false;
        }
    }
}
