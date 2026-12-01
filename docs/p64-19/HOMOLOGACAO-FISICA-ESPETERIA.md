# Homologação física na Espeteria

Usar operador, mesas, produtos e pagamentos fictícios em ambiente experimental. Registrar SHA, ambiente HTTPS, modelo e versão de cada equipamento, horário em Brasília, resultado esperado, resultado observado e evidência.

1. **Windows 11.** Instalar o pacote de teste em uma estação separada. Confirmar o endereço experimental, autenticar o operador, fechar e reabrir o aplicativo. Conferir a persistência da sessão autorizada e dos trabalhos pendentes.
2. **Epson TM-T20X.** Usar a fila `EPSON TM-T20X Receipt`, driver `EPSON TM-T(203dpi) Receipt6`, porta `TMUSB001` e bobina de 80 mm. Conferir descoberta da fila. Apagar o valor de vias e experimentar digitação e colagem de 1, 2, 5 e um valor fora da faixa. Conferir o valor salvo ao reabrir.
3. **Documentos.** Imprimir tickets de cada setor, pré-conta, comprovantes não fiscais e relatórios térmicos previstos. Conferir largura, texto, caracteres acentuados, cabeçalho, quantidade e identificação de vias, avanço de papel e corte. Fotografar exemplos curtos e longos.
4. **Falhas e conciliação.** Desligar a impressora durante um trabalho fictício, testar falta de papel e reiniciar a estação. Registrar separadamente a aceitação do spooler e a verificação no papel. Conferir o estado indeterminado e a reimpressão autorizada. Cancelar pedidos antes e depois da primeira tentativa.
5. **Android e iPhone.** Instalar a PWA usando HTTPS experimental. Abrir mesa ou comanda, enviar itens a setores distintos, verificar estado parcial e total, perder conexão, retomar o aplicativo e sincronizar. Conferir uma única operação no servidor após reconexão.
6. **Conferência de turno.** Conciliar pedidos, pagamentos, caixa, cozinha e estoque entre navegador, Windows e mobile. Registrar cada divergência com a sequência de ações e repetir o caso na revisão que trouxer a correção.

7. **Revisão da P64.19.** Confirme o SHA do [relatório](P64.19-RELATORIO-FINAL.md) antes do turno. Faça lançamento por Windows, Android e iPhone. Observe os pedidos no KDS, marque-os prontos e confira a atualização nos clientes. Compare transferência, divisão, fiado fictício e dois fechamentos com os valores esperados.
8. **Recuperação.** Gere o backup externo fictício e restaure em destino separado. Compare contagens, saldos e estoque. Registre os resultados por dispositivo, terminal e setor com data, versão e evidência sanitizada. [Comandos de backup e restauração](BACKUP-EXTERNO.md)
