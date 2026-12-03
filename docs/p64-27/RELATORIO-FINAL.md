# Apollo PDV 3.0.1 P64.27

**BLOQUEADA para homologação operacional.** O código e as evidências desta rodada estão na [branch experimental solicitada](https://github.com/paulobhzt-tech/Apollo/tree/feat/p64-27-consolidacao-definitiva-operacional). A ponta publicada e os commits da rodada estão no [histórico da branch](https://github.com/paulobhzt-tech/Apollo/commits/feat/p64-27-consolidacao-definitiva-operacional/).

| Item | Resultado |
| --- | --- |
| SHA inicial P64.26 | `1cb9ee605f69d38e0105a272b35ef939994303a0` |
| Base efetiva antes das edições | `ed8bdb30332850e3bca9ab1e03093c63a8a41ff2`, com as duas P64.27 e as entregas até P64.33 |
| Build local funcional | `3a00c95321fa29be1d9d5d3f94a2547bc0908548` |
| Histórico nesta rodada | Quatro commits próprios após a base efetiva. A branch contém 30 commits posteriores à base P64.26, incluindo o trabalho herdado. |
| Revisão da bateria e dos pacotes finais | `fd07d18cf3a19068adcf1ca54634fe6e15bd0a97` |
| Alterações nesta rodada | Contraste do histórico no tema claro. Semântica e prioridade do F3. Cobertura de regressão, CI experimental e verificador de migração Rclone. |
| Funcionalidades preservadas | Recebimento e arredondamento já integrados, quitação autônoma, Apollo Lite, Smart Sync, AppShell e perfil Epson. A base foi preservada por fast-forward. |
| Interface | [Matriz com 76 nomes e hashes](MATRIZ-76-REFERENCIAS.md). Zero cotejos com os arquivos originais. 80 [capturas de execução](PREVIAS-VISUAIS.md) disponíveis. |
| Financeiro, estoque e Smart Sync | Bateria de regressão local aprovada. A carga local de 10, 30, 50 e 100 sessões passou. Foram 25 vendas únicas, 25 reenvios, baixa de estoque de 100 para 75 e diferença de R$ 0,00. |
| Impressão | Build Windows do agente gerado na CI. Aceite físico, papel e corte permanecem pendentes. |
| Backup e restauração | Laboratório local com 52 documentos, 38 coleções e zero falhas. Ensaio externo fictício aprovado na CI. Restore via Google Drive da candidata segue pendente. |
| VPS, Windows e dispositivos | Instalador gerado e validado em Windows Server 2022 e 2025, com status Authenticode `NotSigned`. Diagnóstico da VPS, Windows 11 físico, Android e iPhone físicos pendentes. |
| Oito horas | Ensaio contínuo pendente. Executor persistente disponível. |
| Google OAuth | OAuth pessoal pendente por dependência externa — backup atual preservado. |

[Resultados e limitações dos testes](TESTES-COMPLETOS.md) · [Checkpoints](CHECKPOINTS.md) · [Rollback](ROLLBACK.md) · [Manifesto do build local](MANIFESTO-BUILD.json) · [Hashes](SHA256SUMS)

[Docker/Web/PWA e bundle](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142794901/artifacts/15744713554) · [Instalador Windows experimental](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142795221/artifacts/15745945500) · [Print Agent](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142794952/artifacts/15744648232) · [Auditoria visual e carga](https://github.com/paulobhzt-tech/Apollo/actions/runs/47142795074)

## Pendências para o aceite

Disponibilizar `telas.zip` e executar o cotejo individual. Em laboratório persistente e autorizado, completar o [ensaio de oito horas](TESTES-8-HORAS.md), os testes em [equipamentos físicos](HOMOLOGACAO-FISICA.md) e o ensaio com [backup externo da candidata](BACKUP-RESTAURACAO.md). A instalação experimental na VPS depende de acesso e [diagnóstico atualizado](VPS-HOSTGATOR.md).

A publicação foi limitada à branch experimental. A principal, a produção, o banco real e os backups existentes permaneceram intactos.

## Inventário da base

Os relatórios anteriores registram [Smart Sync, interface e impressão da P64.18](../p64-18/), [referências e pendências da P64.19](../p64-19/), [comparação visual da P64.20](../p64-20/), [consolidação da P64.21](../p64-21/), [reconstrução da P64.22](../p64-22/), [correções da P64.23](../p64-23/), [validação da P64.24](../p64-24-validacao/), [capturas da P64.25](../p64-25/) e [conciliação da P64.26](../p64-26/VALIDACAO.md). As duas linhas P64.17 foram inventariadas nas refs do checkpoint inicial. Os pontos ainda abertos de cotejo visual, estabilidade prolongada, dispositivos e infraestrutura estão na [lista de pendências](PENDENCIAS.md).
