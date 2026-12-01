<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal;

use SmokeHouse\Fiscal\Nfce\MontadorNfce;
use SmokeHouse\Fiscal\Nfce\Payload;
use SmokeHouse\Fiscal\Sefaz\ServicoSefaz;
use SmokeHouse\Fiscal\Segredos\Cofre;
use SmokeHouse\Fiscal\Segredos\Credenciais;

/**
 * Rotas do serviço (contrato no README). Sem estado: nada é gravado em disco; quem guarda XML,
 * DANFE e situação é a Edge Function, no Storage e no banco.
 *
 * Respostas: 200 com o resultado; 401 sem token; 404 rota; 422 dados recusados (lista em "erros");
 * 500 falha interna (sem detalhe de segredo).
 */
final class Aplicacao
{
    private readonly Cofre $cofre;
    private readonly Credenciais $credenciais;
    private readonly ServicoSefaz $sefaz;

    public function __construct(private readonly Config $config)
    {
        $this->cofre = new Cofre($config->chaveCofre);
        $this->credenciais = new Credenciais($this->cofre, $config->diretorioSegredos);
        $this->sefaz = new ServicoSefaz($config);
    }

    /** @return array{0:int, 1:array<string,mixed>} */
    public function tratar(string $metodo, string $caminho, ?string $authorization, string $corpo): array
    {
        if ($caminho === '/healthz') {
            return [200, ['status' => 'ok', 'transmissao' => $this->config->transmissao]];
        }
        if ($authorization === null || !hash_equals('Bearer ' . $this->config->token, $authorization)) {
            return [401, ['erro' => 'não autorizado']];
        }
        if ($metodo !== 'POST') {
            return [405, ['erro' => 'use POST']];
        }
        $req = json_decode($corpo === '' ? '{}' : $corpo, true);
        if (!is_array($req)) {
            return [400, ['erro' => 'JSON inválido']];
        }

        try {
            return match ($caminho) {
                '/v1/nfce/montar' => [200, $this->montar($req, false)],
                '/v1/nfce/emitir' => [200, $this->montar($req, true)],
                '/v1/nfce/consultar' => [200, $this->consultar($req)],
                '/v1/nfce/cancelar' => [200, $this->cancelar($req)],
                '/v1/nfce/inutilizar' => [200, $this->inutilizar($req)],
                '/v1/sefaz/status' => [200, $this->status($req)],
                '/v1/segredos/cifrar' => [200, $this->cifrar($req)],
                '/v1/certificado/validar' => [200, $this->validarCertificado($req)],
                '/v1/danfe' => [200, $this->danfe($req)],
                default => [404, ['erro' => 'rota não encontrada']],
            };
        } catch (ErroValidacao $e) {
            return [422, ['erro' => 'dados recusados', 'erros' => $e->erros]];
        } catch (\TypeError $e) {
            return [422, ['erro' => 'dados recusados', 'erros' => ['tipo de campo inválido no corpo da requisição']]];
        }
    }

    /**
     * montar: monta e, com certificado, assina e valida no XSD (sem transmitir).
     * emitir: monta, assina e, conforme a nota, guarda em contingência ou transmite.
     *
     * @param array<string,mixed> $req
     * @return array<string,mixed>
     */
    private function montar(array $req, bool $emitir): array
    {
        $p = Payload::validar($req);
        $m = (new MontadorNfce($this->config))->montar($p);
        $out = [
            'chave' => $m['chave'],
            'numero' => $p['nota']['numero'],
            'serie' => $p['nota']['serie'],
            'tp_emis' => $p['nota']['contingencia'] !== null ? 9 : 1,
            'valor_total' => $m['vNF'],
            'ibscbs' => $m['ibscbs'],
            'tributos_aprox' => $m['tributos_aprox'],
            'itens' => $m['itens'],
            'avisos' => $m['avisos'],
        ];

        $temCertificado = isset($req['certificado']) && is_array($req['certificado']);
        if (!$emitir && !$temCertificado) {
            return $out + ['situacao' => 'montada', 'assinada' => false, 'xml_base64' => base64_encode($m['xml'])];
        }
        if ($emitir) {
            // Vale também para a contingência: o cupom tpEmis 9 já é documento fiscal.
            $this->config->exigirTransmissao($p['ambiente']);
        }

        $cred = $this->credenciais->resolver($req, $p['loja']);
        $tools = $this->sefaz->tools($p['emitente'], $p['ambiente'], $cred);
        $assinado = $this->sefaz->assinar($tools, $m['xml']);
        unset($cred);

        if (!$emitir) {
            return $out + ['situacao' => 'assinada', 'assinada' => true, 'dh_emi' => ServicoSefaz::dhEmiDoXml($assinado), 'xml_base64' => base64_encode($assinado)];
        }

        if ($p['nota']['contingencia'] !== null) {
            // FS-06: XML assinado na hora com tpEmis 9 e DANFE "EMITIDA EM CONTINGÊNCIA".
            // Transmitir depois é com /v1/nfce/emitir de novo (mesmo XML) ou rota própria (FS-06).
            return $out + [
                'situacao' => 'contingencia',
                'xml_base64' => base64_encode($assinado),
                'danfe_pdf_base64' => base64_encode(ServicoSefaz::danfe($assinado)),
            ];
        }

        return $this->transmitirAssinado($tools, $assinado, $p['ambiente'], $out);
    }

    /**
     * Transmite o XML já assinado e monta a resposta. Depois de transmitir, nenhuma exceção sai daqui (nem 422 nem 500): a SEFAZ
     * pode ter autorizado, e a Edge Function só recupera a nota se receber a chave e o XML. O que não deu para montar vira
     * `sem_resposta`, com `xml_assinado_base64`.
     *
     * @param array<string,mixed> $out campos já conhecidos (chave, número, itens, IBS/CBS…)
     * @return array<string,mixed>
     */
    private function transmitirAssinado(\NFePHP\NFe\Tools $tools, string $assinado, int $ambiente, array $out): array
    {
        $r = $this->sefaz->autorizar($tools, $assinado, $ambiente);
        try {
            $out = $out + ['situacao' => $r['situacao'], 'cstat' => $r['cstat'] ?? null, 'motivo' => $r['motivo'] ?? null,
                'protocolo' => $r['protocolo'] ?? null, 'data_autorizacao' => $r['data_autorizacao'] ?? null,
                'dh_emi' => ServicoSefaz::dhEmiDoXml($assinado)];
            // Duplicidade (204/539): a chave com que a SEFAZ já tem o número e o que a consulta respondeu sobre ela.
            foreach (['chave_autorizada', 'duplicidade', 'aviso'] as $k) {
                if (isset($r[$k])) {
                    $out[$k] = $r[$k];
                }
            }
            if (isset($r['xml_autorizado'])) {
                $out['xml_base64'] = base64_encode($r['xml_autorizado']);
                if ($r['situacao'] === 'autorizada') {
                    try {
                        $out['danfe_pdf_base64'] = base64_encode(ServicoSefaz::danfe($r['xml_autorizado']));
                    } catch (\Throwable $e) {
                        $out['danfe_pdf_base64'] = null; // DANFE é acessório: a nota já está autorizada
                        $out['avisos'][] = $e->getMessage();
                    }
                }
            } else {
                $out['xml_assinado_base64'] = base64_encode($assinado);
            }
            return $out;
        } catch (\Throwable $e) {
            return ['situacao' => 'sem_resposta', 'cstat' => $r['cstat'] ?? null, 'motivo' => 'resposta montada com erro (a nota pode ter sido autorizada): ' . mb_substr($e->getMessage(), 0, 200),
                'protocolo' => $r['protocolo'] ?? null, 'data_autorizacao' => $r['data_autorizacao'] ?? null,
                'xml_assinado_base64' => base64_encode($assinado)] + $out;
        }
    }

    /**
     * Consulta pela chave. Com `xml_assinado_base64` (o XML que a loja guardou ao assinar) e a nota autorizada, devolve também o
     * procNFe (`xml_base64`) e o DANFE: é como se recupera uma nota autorizada cuja resposta se perdeu. Se o XML guardado não é o
     * da nota autorizada (digest diferente), `xml_base64` vem null com um aviso.
     *
     * @param array<string,mixed> $req @return array<string,mixed>
     */
    private function consultar(array $req): array
    {
        [$loja, $amb, $emit] = $this->cabecalho($req);
        $tools = $this->sefaz->tools($emit, $amb, $this->credenciais->resolver($req, $loja));
        $r = $this->sefaz->consultar($tools, (string) ($req['chave'] ?? ''), $amb);
        $resposta = $r['protocolo_xml'] ?? null;
        unset($r['protocolo_xml']);
        $guardado = isset($req['xml_assinado_base64']) ? base64_decode((string) $req['xml_assinado_base64'], true) : false;
        if (($r['situacao'] ?? '') === 'autorizada' && is_string($guardado) && $guardado !== '' && is_string($resposta)) {
            $proc = ServicoSefaz::procNfe($guardado, $resposta);
            $r['xml_base64'] = $proc !== null ? base64_encode($proc) : null;
            if ($proc === null) {
                $r['avisos'] = ['o XML guardado não é o da nota autorizada: não foi possível montar o procNFe'];
            } else {
                try {
                    $r['danfe_pdf_base64'] = base64_encode(ServicoSefaz::danfe($proc));
                } catch (ErroValidacao $e) {
                    $r['danfe_pdf_base64'] = null; // DANFE é acessório: a nota já está autorizada
                    $r['avisos'] = [$e->getMessage()];
                }
            }
        }
        return $r;
    }

    /** @param array<string,mixed> $req @return array<string,mixed> */
    private function cancelar(array $req): array
    {
        [$loja, $amb, $emit] = $this->cabecalho($req);
        $tools = $this->sefaz->tools($emit, $amb, $this->credenciais->resolver($req, $loja));
        $r = $this->sefaz->cancelar(
            $tools,
            $amb,
            (string) ($req['chave'] ?? ''),
            (string) ($req['protocolo'] ?? ''),
            (string) ($req['justificativa'] ?? ''),
            isset($req['chave_substituta']) && $req['chave_substituta'] !== '' ? (string) $req['chave_substituta'] : null
        );
        $r['xml_evento_base64'] = $r['xml_evento'] !== null ? base64_encode($r['xml_evento']) : null;
        unset($r['xml_evento']);
        return $r;
    }

    /** @param array<string,mixed> $req @return array<string,mixed> */
    private function inutilizar(array $req): array
    {
        [$loja, $amb, $emit] = $this->cabecalho($req);
        $tools = $this->sefaz->tools($emit, $amb, $this->credenciais->resolver($req, $loja));
        $r = $this->sefaz->inutilizar(
            $tools,
            $amb,
            (int) ($req['serie'] ?? 0),
            (int) ($req['numero_inicial'] ?? 0),
            (int) ($req['numero_final'] ?? 0),
            (string) ($req['justificativa'] ?? ''),
            isset($req['ano']) ? (int) $req['ano'] : null
        );
        $r['xml_evento_base64'] = $r['xml_evento'] !== null ? base64_encode($r['xml_evento']) : null;
        unset($r['xml_evento']);
        return $r;
    }

    /** @param array<string,mixed> $req @return array<string,mixed> */
    private function status(array $req): array
    {
        [$loja, $amb, $emit] = $this->cabecalho($req);
        $tools = $this->sefaz->tools($emit, $amb, $this->credenciais->resolver($req, $loja));
        return $this->sefaz->status($tools, $amb);
    }

    /**
     * HOST › Fiscal manda a senha do certificado ou o CSC uma vez (pela Edge Function, HTTPS);
     * volta só o cifrado, que o banco guarda. O texto claro não é gravado nem logado.
     *
     * @param array<string,mixed> $req
     * @return array<string,string>
     */
    private function cifrar(array $req): array
    {
        $loja = (string) ($req['loja'] ?? '');
        $proposito = (string) ($req['proposito'] ?? '');
        $valor = (string) ($req['valor'] ?? '');
        return ['cifrado' => $this->cofre->cifrar($valor, $proposito, $loja)];
    }

    /** @param array<string,mixed> $req @return array<string,mixed> */
    private function validarCertificado(array $req): array
    {
        $loja = (string) ($req['loja'] ?? '');
        $cred = $this->credenciais->resolver($req, $loja);
        try {
            $c = \NFePHP\Common\Certificate::readPfx($cred['pfx'], $cred['senha']);
        } catch (\Throwable) {
            return ['valido' => false, 'motivo' => 'certificado inválido ou a senha não confere'];
        }
        $ate = $c->getValidTo();
        return [
            'valido' => !$c->isExpired(),
            'motivo' => $c->isExpired() ? 'certificado vencido' : 'certificado válido',
            'titular' => $c->getCompanyName(),
            'cnpj' => $c->getCnpj(),
            'valido_de' => $c->getValidFrom()?->format('Y-m-d'),
            'valido_ate' => $ate?->format('Y-m-d'),
        ];
    }

    /** @param array<string,mixed> $req @return array<string,string> */
    private function danfe(array $req): array
    {
        $xml = base64_decode((string) ($req['xml_base64'] ?? ''), true);
        if ($xml === false || $xml === '') {
            throw new ErroValidacao(['xml_base64 obrigatório']);
        }
        return ['danfe_pdf_base64' => base64_encode(ServicoSefaz::danfe($xml))];
    }

    /**
     * Cabeçalho comum das rotas de evento: loja, ambiente e emitente mínimo (cnpj, razao, uf).
     *
     * @param array<string,mixed> $req
     * @return array{0:string, 1:int, 2:array{cnpj:string, razao:string, uf:string}}
     */
    private function cabecalho(array $req): array
    {
        $loja = (string) ($req['loja'] ?? '');
        $amb = (int) ($req['ambiente'] ?? 0);
        $em = is_array($req['emitente'] ?? null) ? $req['emitente'] : [];
        $emit = [
            'cnpj' => strtoupper(preg_replace('/[^0-9A-Za-z]/', '', (string) ($em['cnpj'] ?? '')) ?? ''),
            'razao' => (string) ($em['razao'] ?? ''),
            'uf' => strtoupper((string) ($em['uf'] ?? '')),
        ];
        $erros = [];
        if (!preg_match('/^[A-Z]{3}$/', $loja)) {
            $erros[] = 'loja deve ser o código de 3 letras';
        }
        if (!in_array($amb, [1, 2], true)) {
            $erros[] = 'ambiente deve ser 1 ou 2';
        }
        if (!preg_match('/^[A-Z0-9]{12}\d{2}$/', $emit['cnpj']) || $emit['razao'] === '' || !isset(Payload::CUF[$emit['uf']])) {
            $erros[] = 'emitente.cnpj, emitente.razao e emitente.uf obrigatórios';
        }
        if ($erros) {
            throw new ErroValidacao($erros);
        }
        // A guarda vem antes de abrir o certificado: com a transmissão desligada nem toca no segredo.
        $this->config->exigirTransmissao($amb);
        return [$loja, $amb, $emit];
    }
}
