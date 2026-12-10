# Rollback

A evidência do CI registra reversão da aplicação e restauração em banco de teste. O rollback na VPS com a configuração efetiva e a migração correspondente permanece pendente. Fixar imagem, digest, configuração, versão de schema e momento do checkpoint. Verificar compatibilidade do aplicativo anterior com o banco atualizado antes de alternar a aplicação.

Na reversão, preservar operações novas, filas e evidências. Revisar e reconciliar essas operações em cópia isolada antes de autorizar qualquer intervenção no banco operacional. Para o agente, conferir as operações pendentes e indeterminadas com o spooler e as vias físicas antes de alternar binários. Restaurar o perfil autorizado preservando a DPAPI e sem repetir automaticamente operações de resultado incerto. [Plano anterior](PLANO-ROLLBACK.md)

O rollback Web em Apache isolado passou com a PWA extraída da imagem oficial de rollback. O teste recusou uma candidata com `index.html` modificado, ativou a candidata íntegra e restaurou o SHA anterior após perda simulada do manifesto. Conferiu rotas, os 103 arquivos por versão e service worker com Chromium. A configuração interna da VPS e o rollback da sua base operacional continuam fora do alcance desse ensaio.
