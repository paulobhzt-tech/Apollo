# Homologação P64.28

Use a candidata experimental da [branch P64.28](https://github.com/paulobhzt-tech/Apollo/commits/feat/p64-28-consolidacao-funcional/) com banco fictício. Identifique o SHA, o equipamento, a versão, o operador e o horário em cada evidência.

| Equipamento | Executar | Registrar |
| --- | --- | --- |
| Epson 80 mm | Enviar cozinha, bar e pré-conta. Conferir as duas vias, o corte e a retomada após falta de papel. | Identificadores do pedido e do trabalho, aceite do spooler, foto das vias e resultado do corte. |
| Windows 11 | Instalar em perfil limpo, conferir SHA-256, abrir o PDV e verificar Print Bridge. Atualizar, desinstalar, reinstalar e testar rollback. | Edição e versão do Windows, SHA do instalador, resultado do Authenticode, início do agente e estado das configurações. |
| Android | Instalar a PWA, entrar por PIN, abrir mesa, enviar pedido, interromper a rede e reconectar. | Modelo, versão, pedido, fila antes e depois, baixa única e observação da cozinha. |
| iPhone | Instalar via Safari, repetir o pedido e interromper a conexão, incluindo retomada após encerrar a PWA. | Modelo, iOS, estado da sessão e fila, pedido reconciliado e horário de entrega. |

No Windows, executar `Get-FileHash .\Apollo-PDV-Setup.exe -Algorithm SHA256` e `Get-AuthenticodeSignature .\Apollo-PDV-Setup.exe`. A instalação limpa em Windows Server do CI é evidência automatizada. A validação física de cada equipamento permanece pendente.

## VPS experimental e backup

No console autorizado do HostGator, executar primeiro `bash deploy/vps/audit-homologation-host.sh` para inventariar recursos, listeners e serviços. Usar `deploy/vps/compose.p6413-lab.yaml` com projeto `apollo-p6428-lab`, arquivos de configuração exclusivos fora do repositório, porta livre em loopback e credenciais novas. A URI de banco deve resolver para o serviço `mongo` da rede interna do projeto. Fixar a imagem pelo SHA e, antes de subir, conferir o plano com `docker compose -p apollo-p6428-lab --env-file /caminho/do/lab.env -f deploy/vps/compose.p6413-lab.yaml config --quiet`. Validar o manifesto do pacote, confirmar saúde e executar a validação somente com dados fictícios.

Inspecionar o timer e os registros existentes com `systemctl list-timers --all apollo-cloud-backup.timer` e `journalctl -u apollo-cloud-backup.service --since "1 hour ago" --no-pager`. Em destino experimental autorizado, conferir múltiplas entregas consecutivas com intervalo de 15 minutos, comparar seus manifestos e restaurar uma cópia em banco isolado. Registrar RPO e RTO observados. A inspeção do timer, sozinha, comprova apenas a programação.
