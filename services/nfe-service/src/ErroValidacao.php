<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal;

use RuntimeException;

/**
 * Dados da nota recusados antes de chegar à SEFAZ (HTTP 422). As mensagens vão para a tela do
 * HOST/caixa: nunca incluem certificado, senha ou CSC.
 */
final class ErroValidacao extends RuntimeException
{
    /** @param list<string> $erros */
    public function __construct(public readonly array $erros)
    {
        parent::__construct(implode('; ', $erros));
    }
}
