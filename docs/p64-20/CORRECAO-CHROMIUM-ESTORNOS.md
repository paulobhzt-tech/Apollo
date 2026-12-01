# Conciliação da auditoria Chromium da P64.19

O cenário abriu R$ 100,00 no caixa que recebeu os estornos de outros turnos. O retorno da API registrou dois ajustes de R$ 6,00 em dinheiro e R$ 4,00 em Pix cada, saldo físico esperado de R$ 88,00 e total por Pix de −R$ 8,00. A asserção do cenário esperava R$ 84,00. Com os ajustes exibidos no log, o cálculo do saldo físico é R$ 100,00 − R$ 12,00 = R$ 88,00.

A etapa financeira ainda precisa validar as alocações dos pagamentos de origem, a regra do estorno parcial, a repetição idempotente e o fechamento real em laboratório. Nenhum valor do teste foi alterado nesta entrega visual. [Log Chromium da P64.19](https://github.com/paulobhzt-tech/Apollo/actions/runs/46650746967/job/142653949686)
