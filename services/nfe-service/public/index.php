<?php

/**
 * nfe-service · Smoke House PDV
 * Serviço interno de NFC-e (modelo 65). Só na rede interna do Docker, sem porta pública.
 * Autenticação: Authorization: Bearer $NFE_SERVICE_TOKEN (exceto /healthz).
 *
 * Nada de corpo de requisição em log: o corpo carrega o certificado e segredos cifrados.
 */

declare(strict_types=1);

require __DIR__ . '/../vendor/autoload.php';

use SmokeHouse\Fiscal\Aplicacao;
use SmokeHouse\Fiscal\Config;
use SmokeHouse\Fiscal\ConfigInvalida;

ini_set('display_errors', '0');
ini_set('log_errors', '1');
ini_set('expose_php', '0');
// O PHP não lê a variável TZ do contêiner: sem isto o dhEmi depois das 21h sai no dia seguinte.
date_default_timezone_set(getenv('TZ') ?: 'America/Recife');

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$responder = static function (int $status, array $corpo): void {
    http_response_code($status);
    echo json_encode($corpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
};

try {
    $config = Config::doAmbiente(getenv());
} catch (ConfigInvalida $e) {
    // Sobe "doente": o healthcheck falha e o Easypanel mostra o motivo (sem valores).
    error_log('nfe-service: ' . $e->getMessage());
    $responder(503, ['erro' => 'serviço sem configuração válida', 'erros' => $e->erros]);
    return;
}

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$caminho = (string) (parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');
$auth = $_SERVER['HTTP_AUTHORIZATION'] ?? null;
$corpo = $metodo === 'POST' ? (string) file_get_contents('php://input') : '';

try {
    [$status, $resposta] = (new Aplicacao($config))->tratar($metodo, $caminho, $auth, $corpo);
} catch (\Throwable $e) {
    $id = bin2hex(random_bytes(6));
    // Só tipo, arquivo e linha: mensagens de exceção podem conter trechos do XML do cliente.
    error_log(sprintf('nfe-service falha %s: %s em %s:%d', $id, $e::class, basename($e->getFile()), $e->getLine()));
    [$status, $resposta] = [500, ['erro' => 'falha interna', 'id' => $id]];
}
unset($corpo);
$responder($status, $resposta);
