<?php

declare(strict_types=1);

namespace SmokeHouse\Fiscal;

use RuntimeException;

/** Ambiente do contêiner incompleto ou com valor de exemplo. As mensagens nunca trazem o valor. */
final class ConfigInvalida extends RuntimeException
{
    /** @param list<string> $erros */
    public function __construct(public readonly array $erros)
    {
        parent::__construct('configuração inválida: ' . implode('; ', $erros));
    }
}
