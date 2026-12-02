# Ensaio operacional contínuo

O ensaio iniciou em 2 de dezembro de 2026 às 11h51 em Brasília com o build `b75e7a770a795e1ceda2b5bce0c9eb0f9901f0a0`. O serviço e o namespace são exclusivos do ensaio. A réplica MongoDB local é compartilhada com outros bancos fictícios do laboratório.

A fase inicial usa 10 sessões. Quatro são operadores, incluindo dois caixas, e seis leem catálogo e mesas. O executor mantém o alvo monotônico de 28.800 segundos e registra checkpoints. Os ciclos conferem caixa, estorno, estoque e reenvio. O primeiro ciclo conciliou os dois caixas com diferença de R$ 0,00 e estoque monitorado de 99 unidades.

O regime de 30, 50 e 100 sessões para esta revisão, o ciclo completo de 28.800 segundos e o resultado financeiro de ponta a ponta seguem pendentes. A amostra publicada documenta a duração comprovada. [Checkpoints](evidencias/ensaio-parcial.jsonl)
