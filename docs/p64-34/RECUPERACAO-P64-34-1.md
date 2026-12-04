# P64.34.1 — Recuperação da homologação

## Epson TM‑T20X

Em 03/12/2026, o proprietário executou HF2 em uma Epson TM‑T20X e confirmou impressão automática após religar, exatamente duas vias, corte separado, acentos e cedilhas corretos, negrito e nitidez corretos e ausência de impressão adicional. Fonte da confirmação: declaração do proprietário na solicitação da P64.34.1.

O SHA e a versão do agente desse teste físico continuam sem vínculo documental. HF1 e a matriz original de 19 critérios continuam pendentes de recuperação. O roteiro operacional de 21 cenários permanece como controle independente. O teste de integração em fila PDF da candidata 5cdcaac comprova o aceite pelo spooler virtual. O novo teste de gravação de estado em PowerShell 5.1 verifica a correção sem enviar um trabalho à impressora.

## Continuidade do ensaio

Execute `tools/p6431-endurance.ps1` em Docker Desktop Linux com a imagem que declara o mesmo SHA do checkout e com área nova de evidências. O monitor Windows roda em um processo separado, solicita que o sistema permaneça ativo e acompanha o log Kernel-Power e o heartbeat do executor. O monitor encerra o ensaio diante de uma suspensão observada, de uma lacuna no host, de heartbeat vencido ou de falha do próprio monitor. Revise o evento `completed` e a liberação do pedido de energia em `host-watchdog.jsonl` junto com o resultado do executor. O pedido é temporário e o plano de energia fica intacto. Uma suspensão explícita ainda pode ser solicitada pelo sistema ou pelo usuário.

## Restauração externa

Com OAuth válido, use um destino Google Drive com prefixo novo, configuração privada do Rclone e chaves age exclusivas do laboratório. Aponte `APOLLO_BACKUP_COMPOSE_FILE`, `APOLLO_BACKUP_PROJECT`, `APOLLO_BACKUP_DATABASE` e `APOLLO_BACKUP_STATE` somente para a instância fictícia. Configure `APOLLO_BACKUP_REMOTE`, `RCLONE_CONFIG` e `APOLLO_BACKUP_RECIPIENT` no ambiente protegido do serviço. Use o timer de 15 minutos existente com retenção desativada nesse ensaio.

Insira transações fictícias identificáveis entre três disparos e registre a hora de cada transação e de cada cópia verificada. Use `deploy/vps/restore-cloud-drill.sh` com o nome de um arquivo do prefixo do laboratório e a identidade age de recuperação. Valide o checksum do arquivo cifrado e compare IDs, caixa e estoque na restauração descartável. Registre o RPO pela diferença entre o instante do incidente simulado e a última transação recuperada. Registre o RTO até concluir a recuperação e a conciliação. Preserve as cópias e manifeste os hashes sem credenciais.
