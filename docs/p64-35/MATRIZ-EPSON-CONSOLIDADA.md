# Verificação da Epson TM‑T20X

Use Windows 11, PowerShell 5.1, fila Epson com bobina de 80 mm e um ambiente Apollo fictício. Registre a versão do agente, o SHA do aplicativo, o hash do pacote, a fila e o driver. Confirme que cada setor usa seu próprio perfil.

| Teste | Evidência esperada |
|---|---|
| Fila vazia e reinício do agente | A consulta continua sem criar trabalho. Uma confirmação pendente é retomada com a mesma tentativa. |
| Cozinha e bar com vias diferentes | Trabalhos por setor e por via. Confira quantidade, corte e papel. |
| Texto e paginação | Acentos, cedilhas, informações em negrito e observação longa legíveis. |
| Impressora desligada e falta de papel | Registre a ordem dos eventos, a retomada e a quantidade final de vias. |
| Pré-conta, comprovante e reimpressão | Confira o documento e o vínculo da autorização. Estoque e caixa permanecem conciliados. |
| Atualização e rollback | Preserve pareamentos, auditoria, arquivos pendentes e versão anterior. |

Registre o aceite pelo spooler e a conferência física em campos separados. A rodada técnica da candidata e o aceite físico têm evidências próprias.
