# Financeiro

O balcão envia o subtotal conferido em centavos. O servidor monta os mesmos itens usados no fechamento, calcula o subtotal e rejeita divergências antes de criar pedido, cupom, pagamento ou baixa. A interface preserva o carrinho e atualiza o catálogo para revisão. Quantidades fracionárias são acumuladas antes do arredondamento do subtotal. O teste em MongoDB cobre rejeição, transação bem-sucedida, reenvio mesmo após mudança de preço e baixa única.

A conciliação de carga e o aceite supervisionado de caixa continuam sujeitos às condições do [checklist](CHECKLIST-LIBERACAO.md).

A regressão de precisão da última revisão rejeitou um pagamento com frações de centavo, registrou uma venda mista de R$ 10,00, verificou o recibo no histórico e fechou o caixa com diferença de R$ 0,00. [Captura da venda mista](evidencias/venda-mista.png)

## Conciliação na branch de consolidação

Em uma réplica fictícia, 50 requisições concorrentes produziram 25 vendas únicas e 25 reenvios idempotentes. Caixa esperado R$ 125,00. Diferença R$ 0,00. A latência p95 das requisições financeiras foi 1,295 s, abaixo do limite de 2 s do teste. [Resultado e identificadores fictícios](evidencias/consolidacao/p43-financial-load.json)
