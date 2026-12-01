# Checkpoints da P64.19

| Checkpoint | Revisão e verificação | Situação |
| --- | --- | --- |
| C0 | Origem a99b3f7. Bundle privado e clone restaurado na tag local `backup/apollo-p64.19-c0`. Réplica de dados fictícios restaurada em outro banco. | Git e restauração local comprovados. Download do ZIP histórico respondeu 403. |
| C1 | af6a8f7 preservado. f15637c configura comparação real P64.18 e P64.19. | Comparação em CI. Revisão integral pendente. |
| C2 | af6a8f7 permite editar quantidades da divisão por item. Bateria de pagamentos em CI. | Conciliação integral e revisão de todos os campos pendentes. |
| C3 | c5ba7f1 altera API, central de impressão e teste de integração. | Cinco testes locais de fila e agente passaram. Aceite físico pendente. |
| C4 | af6a8f7 preserva edição de limites do Smart Sync. | Abertura e recuperação offline, perfis e dispositivos exigem aceite ponta a ponta. |
| C5 | c5ba7f1 aciona laboratório SFTP descartável. | Destino experimental autorizado e ciclo contínuo pendentes. |
| C6 | f15637c dispara empacotamento Web, PWA, Windows, Windows portátil e agente. | Aceite físico pendente. |
| C7 | f15637c fixa SHA no executor de laboratório. | Ver [ensaio contínuo](TESTE-OITO-HORAS.md). |
| C8 | Sondagens HTTPS públicas somente leitura. Rollback integrado em CI. | Acesso administrativo e homologação física pendentes. |
| C9 | Dependente da matriz final e da autorização do proprietário. | PENDENTE. |

A recuperação Git usa a tag privada. Para recuperar a aplicação e os dados fictícios, siga o [rollback](ROLLBACK.md).
