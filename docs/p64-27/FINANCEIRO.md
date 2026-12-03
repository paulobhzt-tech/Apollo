# Financeiro

O balcão envia o subtotal conferido em centavos. O servidor monta os mesmos itens usados no fechamento, calcula o subtotal e rejeita divergências antes de criar pedido, cupom, pagamento ou baixa. A interface preserva o carrinho e atualiza o catálogo para revisão. Quantidades fracionárias são acumuladas antes do arredondamento do subtotal. O teste em MongoDB cobre rejeição, transação bem-sucedida, reenvio mesmo após mudança de preço e baixa única.

A conciliação de carga e o aceite supervisionado de caixa continuam sujeitos às condições do [checklist](CHECKLIST-LIBERACAO.md).
