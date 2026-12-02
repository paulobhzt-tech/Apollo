# Smart Sync

A alteração preserva as operações transacionais e a idempotência dos recibos de quitação por itens. A prévia requer conexão para consultar a comanda aberta e não entra na fila de cobranças. Os resultados de PWA e cofre da P64.24 estão no [relatório anterior](../p64-24-validacao/CONTINUACAO.md). A interrupção HTTPS e o reenvio por perfil precisam de evidência no build P64.25.

[Matriz de interrupção HTTPS e navegação após perda da rede](https://github.com/paulobhzt-tech/Apollo/actions/runs/46919761020)

O diagnóstico de interrupção real passou no Chromium. A execução legada também registrou HTTP 503 no login administrativo da bateria operacional, que usa uma configuração anterior ao laboratório com MFA. O novo workflow do Chromium inclui o ensaio de cofre por perfil, com validação da fila após restabelecer HTTPS. [Execução atualizada](https://github.com/paulobhzt-tech/Apollo/actions/runs/46920809762)
