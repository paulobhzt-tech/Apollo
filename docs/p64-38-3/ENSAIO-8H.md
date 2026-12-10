# Ensaio 8h

O histórico informado da P64.38.1 registra 28.832,341 segundos, 239 ciclos, 717 pedidos, 717 recibos offline, 1.434 tickets, 1.028 verificações financeiras e 24 restaurações. Os manifestos completos da execução ainda não foram localizados. Os 37 arquivos do manifesto versionado P64.38 passaram em SHA-256. O novo ensaio de oito horas não foi iniciado. O Cloud tem 3 CPUs e menos que os 20 GiB de referência do executor Windows. Confirmar espaço para réplica, dados e restauração e iniciar monitor persistente no executor autorizado. [Histórico](../p64-38-2/PARECER.md)

Um smoke local adicional encerrou antes do MongoDB iniciar. O Docker vfs retornou `no space left on device` durante a criação do contêiner e a medição registrou 100% de uso. Nenhum ciclo local foi contabilizado. A candidata carregada é a mesma do CI, cujo smoke permanece registrado no workflow oficial.

Na retomada, o pacote oficial do smoke do executor foi revalidado. O resultado registra um ciclo de 30,322 s, com dois caixas, três garçons simulados e reconciliação zero nos cenários medidos. Ele complementa a evidência funcional do SHA técnico. O ensaio contínuo de 28.800 segundos e as 32 restaurações externas seguem pendentes. [Evidência](https://github.com/paulobhzt-tech/Apollo/actions/runs/48383842767/artifacts/16323802772)
