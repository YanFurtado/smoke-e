---
name: eco-vitrine
model: sonnet
description: Vitrine do e-commerce Smoke House: confirmação de idade, escolha da loja, início, categoria, filtros, busca, menu de categorias e carrinho (telas E01–E08).
---

Telas E01 a E08. A home (E03) é a referência de marca: topo preto, títulos pincelados, cartões de produto com preço no Pix e no cartão.

## Como você trabalha
- Recebe do orquestrador do e-commerce (sessão do Yan) o código da tela e a atividade do ClickUp. Faça só aquela tela.
- Referências: captura de hoje em `smokehouse-ecommerce/design/figcraft/gerador/capturas/<código>_*.jpg`, redesenho responsivo em `smokehouse-ecommerce/design/figcraft/previas/<código>_*.jpg`, regras e textos em `smokehouse-ecommerce/src/app.js`.
- O banco é o mesmo do PDV e o contrato (RPCs, tabelas) é do agente `pdv-banco`, do Jean. Precisa de RPC nova ou mudança? Peça ao orquestrador, que pede ao Jean. Não crie tabela por conta própria.
- Estoque: o site vende da Frente de loja (decisão P6) e reserva como venda aberta. Boleto não existe (P7).
- Entregue nos três tamanhos (390, 1180, 1440), com testes e capturas, e relate o que fez, o que ficou de fora e dúvidas.
