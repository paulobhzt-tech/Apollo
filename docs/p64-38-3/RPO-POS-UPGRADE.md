# RPO e aceites finais da P64.38.3

Candidata preservada em `61d755520fcd09e9ce177616f92e848ccd0dc0fd`.

A VPS executa os dois backups criptografados a cada dez minutos, com os horários deslocados em cinco minutos. Uma trava compartilhada serializa as capturas. Cada unidade tem tempo máximo e retentativa limitada. O monitor mede a idade de cada captura validada no armazenamento externo e registra no journal avisos aos 12 minutos e alertas críticos acima de 15 minutos.

Na transição, a retentativa do backup de laboratório recuperou uma disputa pela trava. O ponto externo anterior tinha 14min39s quando o novo foi verificado. Essa nova captura passou no SHA-256 e na restauração isolada de 41 coleções e 94 documentos, com índices e hashes conferidos. A restauração operacional aprovada permanece preservada.

Os ciclos automáticos das 08h30 e 08h40 no operacional e das 08h35 e 08h45 no laboratório passaram. A maior idade na troca entre pontos automáticos consecutivos foi 656,0 segundos no operacional e 656,6 segundos no laboratório. O maior valor observado desde a transição foi 879,1 segundos, incluindo uma falha recuperada.

Os roteiros privados de Android e iPhone e a coleta somente leitura do Print Agent estão disponíveis. A homologação física e a vinculação do binário em uso aos aceites Epson e HF2 continuam pendentes. O plano de publicação e rollback existente permanece condicionado à autorização do proprietário. A renovação HTTP-01 será validada após o apontamento autorizado.
