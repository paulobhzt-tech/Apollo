# Estado da homologação

| Estado | Escopo |
| --- | --- |
| Implementado | Auto Fit, densidade e preferências por terminal, correções em navegação e zoom, tratamento de compras e quitação por itens vindos de branches Apollo posteriores. Atendimento compacto com alternância de catálogo e comanda, F3 nos dois catálogos, controles de toque e colunas adaptativas no recebimento nesta branch. |
| Testado | Web, frontend, backend selecionado, atendimento compacto, Android emulado, geometria de Mesas e Recebimento em 182 pares por fluxo, PWA, Smart Sync, agente simulado, instalador Windows virtual, backup SFTP fictício e restauração fictícia. [Testes](TESTES.md) |
| Parcial | Cobertura dos 76 cenários, reconstrução individual das telas gerenciais, caixa por pessoa, percentual e valor livre, estornos associados e ensaio contínuo. As capturas registram os estados exercitados no laboratório. [Galeria](PREVIAS.md) |
| Bloqueado | O arquivo privado `telas.zip` e seus 76 PNGs originais estão indisponíveis nesta sessão. Backup periódico no destino externo depende de destino e credenciais autorizados. Nenhuma intervenção foi feita na VPS. [Matriz](MATRIZ-76-REFERENCIAS.md) |
| Aguardando aceite visual | 76 referências aguardam inspeção direta dos originais e decisão do proprietário. Aprovadas nesta rodada: zero. |
| Aguardando homologação física | Epson 80 mm, corte e vias físicas, dispositivo Windows com Print Bridge, instalação PWA e aparelhos Android e iPhone. |

A principal foi conferida no remoto em `b94730282029248b7e1e6153f30381621dfebb51`. A operação desta rodada se limitou à branch experimental, CI de teste e laboratório fictício. [Rollback](ROLLBACK.md)
