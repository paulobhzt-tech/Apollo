# Print Bridge e Epson

O resultado do spooler permanece na fila de conferência mesmo fora da lista recente. A confirmação física muda o estado para `operator_confirmed`. Se o administrador verificar a ausência de papel e de cópias pendentes no spooler, a liberação retira a reserva e recoloca o setor elegível na fila. A operação registra a decisão. A API bloqueia reimpressão durante a conferência e aceita reapresentação da confirmação de envio depois da conferência no papel.

A bateria local executou cinco testes com MongoDB descartável. Os testes Node do desktop usam spooler simulado. Permanecem pendentes ensaios de queda de energia, confirmação individual de vias, avisos parciais por setor e saída física.

Na Epson, registre modelo e driver. Use tickets fictícios de 1, 10, 30, 50 e 100 itens, nas configurações de 1, 2 e 5 vias. Confira acentos, observações longas, corte, pré-conta, comprovante, largura útil e isolamento por setor. Tire o papel, religue e reinicie o agente durante trabalhos separados. Confira a fila Windows e o papel antes de liberar uma tentativa. Registre o resultado, inclusive dos cancelamentos parciais. [Agente Windows](https://github.com/paulobhzt-tech/Apollo/actions/runs/46650747096)
