# Estoque

A regressão transacional exercitou falta de estoque, repetição, venda fracionária, consumo do lote e rollback de estorno no banco fictício. A revisão integral de conversões, custo médio, validade e FEFO depende dos cenários do [checklist](CHECKLIST-LIBERACAO.md). A documentação da base está em [Estoque P64.32](../p64-32/ESTOQUE.md).

## Baixa em carga concorrente

O cenário controlado passou de 100 para 75 unidades de insumo com 25 vendas únicas e 25 reenvios. Cada venda gerou uma única baixa. [Resultado da conciliação](evidencias/consolidacao/p43-financial-load.json)
