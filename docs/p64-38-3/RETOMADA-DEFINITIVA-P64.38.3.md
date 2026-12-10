# Retomada da P64.38.3

Parecer B. A candidata `61d755520fcd09e9ce177616f92e848ccd0dc0fd` permanece congelada.

- O ensaio contínuo, as 32 restaurações externas e a equivalência OCI estão aprovados.
- A VPS ampliada preservou seu IP. O Apache isolado serviu a candidata pelos dois nomes oficiais com certificado válido e MongoDB fictício. DNS público e configuração ativa foram preservados.
- A prova de concorrência reuniu dois caixas, três garçons e backup externo. Foram 211 requisições, 12 vendas, um estorno e 18 reenvios. Os 18 tickets foram únicos e os dois caixas fecharam sem diferença. Latência p95 de 80,4 ms.
- O backup automático externo foi confirmado após o upgrade. A restauração complementar conferiu SHA-256, 20 coleções válidas, 18 documentos e 52 índices. No ciclo medido, o ponto anterior tinha 14min19s quando o novo foi verificado. A cadência do timer não garante o RPO por si só.
- Restam os aceites de Android e iPhone e a identificação do Print Agent em uso para vincular os aceites Epson e HF2. A produção aguarda autorização específica depois dessas verificações.

O laboratório privado depende do executor Windows. As evidências completas, a retomada do laboratório, o checkpoint DNS e o plano de retorno permanecem no workspace do proprietário. Depois da publicação autorizada, verificar o HTTPS público e testar a renovação HTTP-01.
