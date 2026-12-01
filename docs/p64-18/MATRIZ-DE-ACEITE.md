# Matriz de aceite P64.18

| Requisito | Estado | Evidência ou dependência |
| --- | --- | --- |
| Disponibilidade dos SHAs e ancestralidade P64.17 | APROVADO | Inspeção Git e commit de consolidação com dois pais. |
| SHA implantado em P64.17 | BLOQUEADO | O host experimental retorna HTTP 403 nas sondagens públicas. |
| C0 de código | APROVADO | Tag local, bundle verificado e SHA-256 no relatório. |
| C0 de imagem e banco | BLOQUEADO | Espaço insuficiente no laboratório Docker local. |
| Entrada de vias e largura útil | APROVADO | Alterações funcionais no formulário e nos três documentos, build e Vitest. Validação física consta como requisito separado. |
| Durabilidade e fluxo completo do Print Bridge PRO | PENDENTE | Faltam ensaios de reinício, reconciliação e diagnóstico em Windows com Epson. |
| KDS e fila de impressão | PENDENTE | Proteção após cancelamento total implementada. Fluxo parcial por setor, avisos e aceite ponta a ponta ainda em aberto. |
| Revisão dos demais campos numéricos | PENDENTE | Correção aplicada ao campo de vias. |
| Interface, mesas, pagamentos, caixa, estoque e relatórios | PENDENTE | Consolidação de código anterior publicada. Reformulação e conciliação desta revisão em aberto. |
| Smart Sync, abertura offline, Garçom Mobile e Apollo Access | PENDENTE | Diagnóstico operacional e validação ponta a ponta em aberto. |
| Backup externo a cada 15 minutos | PENDENTE | Sem destino externo experimental validado ou restauração nesse destino. |
| Auditoria criptográfica, Apollo IA e painel gerencial | PENDENTE | Consolidação e testes desta revisão em aberto. |
| Web/PWA | APROVADO | Build e verificação do manifesto de 37 arquivos na revisão de código. A matriz de navegadores e dispositivos permanece pendente. |
| Instalador Windows de teste | PENDENTE | Workflow configurado para loopback HTTPS experimental. |
| Pacote Docker atualizado e instalação isolada | PENDENTE | Há imagem intermediária de uma revisão anterior. |
| Testes de concorrência e resistência por oito horas | PENDENTE | Suíte inicial de pagamentos aprovada em CI. Aceite misto de oito horas ainda em aberto. |
| Restauração descartável | APROVADO | Job de restauração da bateria inicial é independente do rollback integrado. |
| Rollback, C1 a C8 e homologação experimental VPS | PENDENTE | Aguardam os respectivos testes e artefatos. |
| Epson, Windows 11, Android e iPhone físicos | BLOQUEADO | Dependem de acesso aos equipamentos e ambiente isolado na Espeteria. |
| Produção e C9 | BLOQUEADO | Liberação depende de homologação concluída e autorização expressa do proprietário. |
