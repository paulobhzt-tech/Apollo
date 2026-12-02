# Divisão de conta

O operador abre a divisão dentro da comanda. **Quitação por itens** mantém o fluxo autorizado e idempotente da P64.24. **Simular rateio** consulta o consumo no servidor e calcula cotas para duas a cinquenta pessoas. O operador pode selecionar a comanda inteira ou um item e usar partes iguais, percentuais com até duas casas ou valores personalizados.

O cálculo usa centavos inteiros. Em partes iguais e percentuais, o restante de centavos é distribuído pelas maiores sobras. Empates seguem a ordem exibida. R$ 100,00 em três partes resulta em R$ 33,34, R$ 33,33 e R$ 33,33. A prévia de uma porção de R$ 28,00 em quatro partes retorna R$ 7,00 para cada pessoa e preserva a quantidade física.

A API exige permissão de caixa, confere a comanda aberta e rejeita identificadores de comanda ou item desatualizados. A prévia calcula consumo antes de ajustes e não cria recibos. A quitação autônoma por cota, estornos vinculados a cotas e a divisão persistida para caixas concorrentes permanecem pendentes.
