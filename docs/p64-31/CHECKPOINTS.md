# Checkpoints P64.31

| CP | Evidência |
| --- | --- |
| 00 | Base `a2f76b38f811556a0de323e4226b5b2f77808159`. SHA-256 e checkout independente do bundle verificados. |
| 01 | Capacidade inicial menor que 500 MiB. Guard protege a reserva do laboratório e o CI aloca os builds pesados. |
| 02 | Inventário conferido e evidência histórica disponível. Comparação dos originais aberta. |
| 03 | Histórico de vendas com regressão de interface. Revisão visual integral aberta. |
| 04–06 | Fiado, conferência de lote e Smart Sync com regressões. |
| 07–08 | Cobertura herdada de Access, Mobile, KDS e impressão. Aceite operacional aberto. |
| 09–10 | Verificar execuções e artefatos da branch para o SHA publicado. |
| 11–13 | Windows e Epson físicos, VPS e backup operacional abertos. |
| 14 | Identificar pelo SHA publicado e testado. |
| 15–16 | Ensaio real e aceite físico abertos. |
| 17 | Relatório de situação e evidências. |

Para recuperar, valide o SHA-256 do artefato, rode `git bundle verify` em um repositório Git e clone o bundle em diretório separado. Compare `git rev-parse HEAD` com o SHA da execução.
