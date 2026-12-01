<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal\Sefaz;

use NFePHP\Common\Certificate;
use NFePHP\Common\Soap\SoapCurl;
use NFePHP\DA\NFe\Danfce;
use NFePHP\NFe\Common\Standardize;
use NFePHP\NFe\Complements;
use NFePHP\NFe\Tools;
use SmokeHouse\Fiscal\Config;
use SmokeHouse\Fiscal\ErroValidacao;
use SmokeHouse\Fiscal\Nfce\MontadorNfce;

/**
 * Conversa com a SEFAZ pela sped-nfe: assinatura (com QR Code), autorização, consulta,
 * cancelamento (110111 e 110112) e inutilização. Toda transmissão passa pela guarda de
 * ambiente da Config (desligada por padrão; produção só com pedido explícito).
 */
final class ServicoSefaz
{
    /** cStat de nota denegada (irregularidade do emitente ou do destinatário). */
    private const DENEGADA = ['110', '301', '302', '303'];

    public function __construct(private readonly Config $config)
    {
    }

    /**
     * @param array{cnpj:string, razao:string, uf:string} $emitente
     * @param array{pfx:string, senha:string, csc:?string, csc_id:?string} $cred
     */
    public function tools(array $emitente, int $ambiente, #[\SensitiveParameter] array $cred): Tools
    {
        try {
            $certificado = Certificate::readPfx($cred['pfx'], $cred['senha']);
        } catch (\Throwable) {
            // Sem detalhe: a mensagem da lib não ajuda o operador e não deve ir para log.
            throw new ErroValidacao(['certificado A1 inválido ou a senha não confere']);
        }
        if ($certificado->isExpired()) {
            throw new ErroValidacao(['certificado A1 vencido: cadastre o novo no HOST › Fiscal']);
        }
        if ($ambiente === 1 && $this->qrVersao($emitente['uf'], $ambiente) < 300 && (empty($cred['csc']) || empty($cred['csc_id']))) {
            throw new ErroValidacao(['produção nesta UF ainda usa QR Code v2: CSC e id do CSC são obrigatórios']);
        }
        $config = json_encode([
            'atualizacao' => date('Y-m-d H:i:s'),
            'tpAmb' => $ambiente,
            'razaosocial' => $emitente['razao'],
            'cnpj' => $emitente['cnpj'],
            'siglaUF' => $emitente['uf'],
            'schemes' => MontadorNfce::SCHEMA,
            'versao' => '4.00',
            'tokenIBPT' => '',
            'CSC' => $cred['csc'] ?? '',
            'CSCid' => $cred['csc_id'] ?? '',
        ], JSON_THROW_ON_ERROR);
        $tools = new Tools($config, $certificado);
        $tools->model(65);
        $soap = new SoapCurl($certificado);
        $soap->timeout($this->config->timeoutSefaz);
        $tools->loadSoapClass($soap);
        return $tools;
    }

    /** Assina, valida contra o XSD do PL_010h e injeta o QR Code da versão vigente da UF. */
    public function assinar(Tools $tools, string $xml): string
    {
        try {
            return $tools->signNFe($xml);
        } catch (\Throwable $e) {
            throw new ErroValidacao(['XML recusado na assinatura ou no schema: ' . mb_substr($e->getMessage(), 0, 1500)]);
        }
    }

    /**
     * Autorização síncrona (indSinc=1). Sem resposta da SEFAZ volta "sem_resposta": quem chamou decide pela contingência
     * (FS-06), nunca este serviço sozinho.
     *
     * Regra de ouro: depois de transmitir, NENHUMA exceção sai daqui (nem 422 nem 500). A SEFAZ pode ter autorizado, e a
     * Edge Function só consegue consultar e recuperar a nota se receber a resposta. Tudo que não deu para ler vira
     * `sem_resposta`, e `rejeitada` só quando a SEFAZ devolveu o protocolo da nota com um cStat de rejeição.
     *
     * @return array<string,mixed>
     */
    public function autorizar(Tools $tools, string $assinado, int $ambiente): array
    {
        $this->config->exigirTransmissao($ambiente);
        // Antes de transmitir: um erro aqui ainda é 422, porque nada saiu.
        $chaveXml = self::chaveDoXml($assinado);
        try {
            $resp = $tools->sefazEnviaLote([$assinado], (string) random_int(100000000000000, 999999999999999), 1);
            $st = (new Standardize())->toStd($resp);
            if ((string) ($st->cStat ?? '') === '103' && !empty($st->infRec->nRec)) {
                sleep(2);
                $resp = $tools->sefazConsultaRecibo((string) $st->infRec->nRec);
                $st = (new Standardize())->toStd($resp);
            }
        } catch (\Throwable $e) {
            return ['situacao' => 'sem_resposta', 'motivo' => 'sem resposta da SEFAZ: ' . mb_substr($e->getMessage(), 0, 300)];
        }
        try {
            return $this->lerResposta($tools, $assinado, $chaveXml, $ambiente, $resp, $st);
        } catch (\Throwable $e) {
            return ['situacao' => 'sem_resposta', 'motivo' => 'resposta da SEFAZ não lida (a nota pode ter sido autorizada): ' . mb_substr($e->getMessage(), 0, 200)];
        }
    }

    /**
     * @param \stdClass $st resposta já convertida (retEnviNFe ou retConsReciNFe)
     * @return array<string,mixed>
     */
    private function lerResposta(Tools $tools, string $assinado, string $chaveXml, int $ambiente, string $resp, \stdClass $st): array
    {
        $prot = $st->protNFe->infProt ?? null;
        if ($prot === null) {
            // Lote sem o protocolo da nota (103 recebido, 105 em processamento, 106 não localizado, serviço parado, falha do lote…): a
            // SEFAZ não disse que a nota foi rejeitada, e ela pode estar processando ou já autorizada. Nunca "rejeitada".
            return ['situacao' => 'sem_resposta', 'cstat' => (string) ($st->cStat ?? ''), 'motivo' => (string) ($st->xMotivo ?? '')];
        }
        $cstat = (string) ($prot->cStat ?? '');
        $motivo = (string) ($prot->xMotivo ?? '');
        $base = [
            'cstat' => $cstat,
            'motivo' => $motivo,
            'chave' => (string) ($prot->chNFe ?? ''),
            'protocolo' => (string) ($prot->nProt ?? ''),
            'data_autorizacao' => (string) ($prot->dhRecbto ?? ''),
        ];
        if (in_array($cstat, ['100', '150'], true) || in_array($cstat, self::DENEGADA, true)) {
            $autorizada = in_array($cstat, ['100', '150'], true);
            try {
                return ['situacao' => $autorizada ? 'autorizada' : 'denegada', 'xml_autorizado' => Complements::toAuthorize($assinado, $resp)] + $base;
            } catch (\Throwable) {
                // A SEFAZ respondeu, mas o procNFe não foi montado: o XML assinado está com quem chamou, a consulta monta de novo.
                return ['situacao' => 'sem_resposta'] + $base + ['aviso' => 'procNFe não montado; consulte a nota para recuperar'];
            }
        }
        // 204/539: duplicidade (reenvio do mesmo número). A SEFAZ já tem uma nota com este número: pode estar autorizada, e então
        // abandonar a venda e inutilizar o número seria inutilizar um número autorizado. A chave que vale é a que a SEFAZ conhece:
        // no 204 é a deste XML; no 539 ("com diferença na chave") vem no xMotivo ([chNFe:...]) e é outra, a da tentativa anterior.
        // Tudo que não for "autorizada" volta sem_resposta, com o que a consulta disse em `duplicidade`: nunca "rejeitada".
        if (in_array($cstat, ['204', '539'], true)) {
            $chaveSefaz = $cstat === '539' ? self::chaveDoMotivo($motivo) : $chaveXml;
            if ($chaveSefaz === null) {
                return ['situacao' => 'sem_resposta'] + $base;
            }
            $c = $this->consultar($tools, $chaveSefaz, $ambiente);
            $base['duplicidade'] = ['chave' => $chaveSefaz, 'situacao' => $c['situacao'] ?? 'outra', 'cstat' => $c['cstat'] ?? '', 'motivo' => $c['motivo'] ?? ''];
            if (($c['situacao'] ?? '') !== 'autorizada') {
                return ['situacao' => 'sem_resposta'] + $base;
            }
            if ($chaveSefaz === $chaveXml && !empty($c['protocolo_xml'])) {
                // Só casa se o XML reenviado for o mesmo (mesmo digest); senão o XML que vale é o da tentativa anterior.
                $xmlAut = self::procNfe($assinado, $c['protocolo_xml']);
                if ($xmlAut !== null) {
                    return ['situacao' => 'autorizada', 'xml_autorizado' => $xmlAut,
                        'cstat' => $c['cstat'], 'motivo' => $c['motivo'], 'chave' => $chaveXml, 'protocolo' => $c['protocolo'],
                        'data_autorizacao' => $c['data_autorizacao'] ?? ''];
                }
            }
            return ['situacao' => 'ja_autorizada', 'chave_autorizada' => $chaveSefaz, 'protocolo' => $c['protocolo'],
                'data_autorizacao' => $c['data_autorizacao'] ?? ''] + $base;
        }
        return ['situacao' => 'rejeitada'] + $base;
    }

    /** @return array<string,mixed> */
    public function consultar(Tools $tools, string $chave, int $ambiente): array
    {
        $this->config->exigirTransmissao($ambiente);
        self::conferirChave($chave);
        try {
            $resp = $tools->sefazConsultaChave($chave);
        } catch (\Throwable $e) {
            return ['situacao' => 'sem_resposta', 'motivo' => 'sem resposta da SEFAZ: ' . mb_substr($e->getMessage(), 0, 300)];
        }
        $st = (new Standardize())->toStd($resp);
        $prot = $st->protNFe->infProt ?? null;
        $cstat = (string) ($st->cStat ?? '');
        $situacao = match (true) {
            in_array($cstat, ['100', '150'], true) => 'autorizada',
            in_array($cstat, ['101', '151', '155'], true) => 'cancelada',
            in_array($cstat, self::DENEGADA, true) => 'denegada',
            $cstat === '217' => 'nao_encontrada',
            default => 'outra',
        };
        return [
            'situacao' => $situacao,
            'cstat' => $cstat,
            'motivo' => (string) ($st->xMotivo ?? ''),
            'protocolo' => (string) ($prot->nProt ?? ''),
            'data_autorizacao' => (string) ($prot->dhRecbto ?? ''),
            // retorno bruto: o Complements usa para juntar o protocolo ao XML assinado; o procEventoNFe do cancelamento sai dele
            'protocolo_xml' => $situacao === 'autorizada' ? $resp : null,
            'resposta_xml' => $resp,
        ];
    }

    /**
     * Cancelamento (110111) ou por substituição (110112, só NFC-e: precisa da chave da nota
     * que substitui). Prazo da UF e senha do supervisor são conferidos no banco antes.
     *
     * @return array<string,mixed>
     */
    public function cancelar(Tools $tools, int $ambiente, string $chave, string $protocolo, string $justificativa, ?string $chaveSubstituta): array
    {
        $this->config->exigirTransmissao($ambiente);
        self::conferirChave($chave);
        $just = trim($justificativa);
        if (mb_strlen($just) < 15 || mb_strlen($just) > 255) {
            throw new ErroValidacao(['justificativa com 15 a 255 caracteres']);
        }
        if ($chaveSubstituta !== null) {
            self::conferirChave($chaveSubstituta);
        }
        $tipo = $chaveSubstituta !== null ? '110112' : '110111';
        try {
            $resp = $chaveSubstituta !== null
                ? $tools->sefazCancelaPorSubstituicao($chave, $just, $protocolo, $chaveSubstituta, $this->config->verProc)
                : $tools->sefazCancela($chave, $just, $protocolo);
        } catch (\Throwable $e) {
            // O evento pode ter sido registrado e a resposta se perdido: quem chamou manda consultar (200 com sem_resposta, não 500).
            return ['sem_resposta' => true, 'ja_cancelada' => false, 'tipo_evento' => $tipo, 'cancelada' => false, 'cstat' => '', 'motivo' => 'sem resposta da SEFAZ: ' . mb_substr($e->getMessage(), 0, 300), 'protocolo' => '', 'data_evento' => '', 'xml_evento' => null];
        }
        $st = (new Standardize())->toStd($resp);
        $ev = $st->retEvento->infEvento ?? $st;
        $cstat = (string) ($ev->cStat ?? $st->cStat ?? '');
        $ok = in_array($cstat, ['135', '155'], true);
        $motivo = (string) ($ev->xMotivo ?? $st->xMotivo ?? '');
        $protocolo = (string) ($ev->nProt ?? '');
        $jaCancelada = false;
        $xmlEvento = null;
        if ($cstat === '573') {
            // Duplicidade de evento: o cancelamento já foi registrado (a resposta anterior se perdeu). A consulta pela chave confirma.
            $c = $this->consultar($tools, $chave, $ambiente);
            if (($c['situacao'] ?? '') === 'cancelada') {
                $ok = true;
                $jaCancelada = true;
                $motivo = ($c['motivo'] ?? '') !== '' ? (string) $c['motivo'] : $motivo;
                // O procEventoNFe do cancelamento original vem dentro da consulta: protocolo e XML do evento.
                $evCons = is_string($c['resposta_xml'] ?? null) ? self::eventoDeCancelamento($c['resposta_xml']) : null;
                if ($evCons !== null) {
                    $xmlEvento = $evCons['xml'];
                    $protocolo = $evCons['protocolo'] !== '' ? $evCons['protocolo'] : $protocolo;
                } elseif (($c['protocolo'] ?? '') !== '') {
                    $protocolo = (string) $c['protocolo'];
                }
            }
        }
        return [
            'ja_cancelada' => $jaCancelada,
            'tipo_evento' => $tipo,
            'cancelada' => $ok,
            'cstat' => $cstat,
            'motivo' => $motivo,
            'protocolo' => $protocolo,
            'data_evento' => (string) ($ev->dhRegEvento ?? ''),
            'xml_evento' => $jaCancelada ? $xmlEvento : ($ok ? self::xmlDoEvento($tools, $resp) : null),
        ];
    }

    /** @return array<string,mixed> */
    public function inutilizar(Tools $tools, int $ambiente, int $serie, int $inicial, int $final, string $justificativa, ?int $ano): array
    {
        $this->config->exigirTransmissao($ambiente);
        if ($inicial < 1 || $final < $inicial || $final > 999999999) {
            throw new ErroValidacao(['faixa de numeração inválida']);
        }
        $just = trim($justificativa);
        if (mb_strlen($just) < 15 || mb_strlen($just) > 255) {
            throw new ErroValidacao(['justificativa com 15 a 255 caracteres']);
        }
        $resp = $tools->sefazInutiliza($serie, $inicial, $final, $just, null, $ano !== null ? substr((string) $ano, -2) : null);
        $st = (new Standardize())->toStd($resp);
        $inf = $st->infInut ?? $st;
        $cstat = (string) ($inf->cStat ?? $st->cStat ?? '');
        return [
            'inutilizada' => $cstat === '102',
            'cstat' => $cstat,
            'motivo' => (string) ($inf->xMotivo ?? $st->xMotivo ?? ''),
            'protocolo' => (string) ($inf->nProt ?? ''),
            'xml_evento' => $cstat === '102' ? self::xmlDoEvento($tools, $resp) : null,
        ];
    }

    /** @return array<string,mixed> */
    public function status(Tools $tools, int $ambiente): array
    {
        $this->config->exigirTransmissao($ambiente);
        try {
            $st = (new Standardize())->toStd($tools->sefazStatus());
        } catch (\Throwable $e) {
            return ['online' => false, 'cstat' => '', 'motivo' => 'sem resposta: ' . mb_substr($e->getMessage(), 0, 300)];
        }
        return ['online' => (string) ($st->cStat ?? '') === '107', 'cstat' => (string) ($st->cStat ?? ''), 'motivo' => (string) ($st->xMotivo ?? '')];
    }

    /**
     * DANFE NFC-e em PDF (bobina de 80 mm). Na contingência (tpEmis 9) a sped-da imprime
     * "EMITIDA EM CONTINGÊNCIA" (conferir na primeira impressão de homologação).
     */
    public static function danfe(string $xml): string
    {
        try {
            return (new Danfce($xml))->render();
        } catch (\Throwable $e) {
            throw new ErroValidacao(['DANFE não gerado: ' . mb_substr($e->getMessage(), 0, 300)]);
        }
    }

    /** "[chNFe:2626...44 dígitos][nProt:...]" no xMotivo da rejeição 539: a chave com que a SEFAZ já tem este número. */
    public static function chaveDoMotivo(string $motivo): ?string
    {
        return preg_match('/chNFe\s*[:=]\s*(\d{44})/i', $motivo, $m) === 1 ? $m[1] : null;
    }

    /**
     * procNFe (o XML autorizado) a partir do XML assinado que a loja guardou e da resposta da consulta. Null quando o XML
     * guardado não é o da nota autorizada (digest diferente): quem chamou avisa, não inventa.
     */
    public static function procNfe(string $assinado, string $respostaConsulta): ?string
    {
        try {
            return Complements::toAuthorize($assinado, $respostaConsulta);
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * procEventoNFe do cancelamento (110111 ou 110112, homologado) dentro de uma resposta de consulta (retConsSitNFe).
     *
     * @return array{xml:string, protocolo:string, cstat:string}|null
     */
    public static function eventoDeCancelamento(string $respostaConsulta): ?array
    {
        $dom = new \DOMDocument();
        if (!@$dom->loadXML($respostaConsulta)) {
            return null;
        }
        $xp = new \DOMXPath($dom);
        $xp->registerNamespace('n', 'http://www.portalfiscal.inf.br/nfe');
        foreach ($xp->query('//n:procEventoNFe') ?: [] as $proc) {
            $tp = $xp->evaluate('string(n:evento/n:infEvento/n:tpEvento)', $proc);
            $cstat = (string) $xp->evaluate('string(n:retEvento/n:infEvento/n:cStat)', $proc);
            if (in_array($tp, ['110111', '110112'], true) && in_array($cstat, ['135', '136', '155'], true)) {
                $xml = $dom->saveXML($proc);
                return $xml === false ? null : [
                    'xml' => $xml,
                    'protocolo' => (string) $xp->evaluate('string(n:retEvento/n:infEvento/n:nProt)', $proc),
                    'cstat' => $cstat,
                ];
            }
        }
        return null;
    }

    /** dhEmi do XML assinado (a hora que vale na nota; o banco grava a do XML autorizado). */
    public static function dhEmiDoXml(string $xml): ?string
    {
        return preg_match('/<dhEmi>([^<]+)<\/dhEmi>/', $xml, $m) === 1 ? $m[1] : null;
    }

    public static function chaveDoXml(string $xml): string
    {
        if (preg_match('/Id="NFe(\d{44})"/', $xml, $m)) {
            return $m[1];
        }
        throw new ErroValidacao(['chave de acesso não encontrada no XML']);
    }

    private static function conferirChave(string $chave): void
    {
        if (!preg_match('/^\d{44}$/', $chave)) {
            throw new ErroValidacao(['chave de acesso com 44 dígitos']);
        }
        if (substr($chave, 20, 2) !== '65') {
            throw new ErroValidacao(['a chave não é de NFC-e (modelo 65)']);
        }
    }

    /** procEventoNFe / ProcInutNFe: o arquivo que o contador guarda junto com a nota. */
    private static function xmlDoEvento(Tools $tools, string $resp): ?string
    {
        try {
            return Complements::toAuthorize($tools->lastRequest, $resp);
        } catch (\Throwable) {
            return null;
        }
    }

    /** Versão do QR Code da NFC-e para a UF e o ambiente, pela tabela de serviços da lib. */
    private function qrVersao(string $uf, int $tpAmb): int
    {
        $arquivo = dirname(__DIR__, 2) . '/vendor/nfephp-org/sped-nfe/storage/wsnfe_4.00_mod65.xml';
        $x = is_file($arquivo) ? @simplexml_load_file($arquivo) : false;
        if ($x === false) {
            return 200; // na dúvida, exige CSC
        }
        $amb = $tpAmb === 1 ? 'producao' : 'homologacao';
        foreach ($x->UF as $u) {
            if ((string) $u->sigla !== strtoupper($uf)) {
                continue;
            }
            $q = $u->$amb->NfeConsultaQR ?? null;
            if ($q) {
                return (int) $q['version'];
            }
        }
        return 200;
    }
}
