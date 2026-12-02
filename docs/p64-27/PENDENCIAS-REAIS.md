# Pendências de homologação P64.27

**BLOQUEADA — COM MOTIVOS ESPECÍFICOS, EVIDÊNCIAS E AÇÕES NECESSÁRIAS**

| Critério | Evidência de partida | Ação necessária |
| --- | --- | --- |
| Referências visuais | A [matriz P64.26](../p64-26/MATRIZ-76.md) registra nomes, SHA-256 e contexto dos 76 PNGs privados. Os originais não foram disponibilizados nesta sessão. | Disponibilizar os PNGs e comparar cada estado com captura da candidata. |
| Compatibilidade física | A [evidência anterior](../p64-26/VALIDACAO.md) registra Windows virtual, Android emulado e WebKit. | Validar Windows 11, Android e iPhone físicos, incluindo PWA, teclado, toque e offline. |
| Epson | O agente e o spooler têm cobertura automatizada anterior. | Conferir papel, corte e duas vias na impressora da Espeteria. |
| VPS e backup externo | A documentação anterior registra restauração em laboratório descartável. | Validar exclusivamente o ambiente experimental autorizado e comprovar periodicidade, RPO e RTO no destino externo. |
| Ensaio longo | A carga curta histórica da P64.26 teve quatro patamares e conciliação de dois caixas. | Registrar oito horas reais de teste no SHA publicado e validar as operações requeridas. |
| Certificado Windows | A assinatura depende de um certificado autorizado. | Conferir assinatura quando o certificado estiver disponível. |

A habilitação do CI da branch cobre a matriz de navegadores, regressão financeira, pacote Docker com rollback isolado, instalador apontando para loopback e carga progressiva. O protocolo de carga progressiva do CI é curto.
