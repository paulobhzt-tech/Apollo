# Pagamentos no backend

Balcão, mesa e quitações parciais ou por cota exigem o ID e a conferência manual do operador. O índice único por referência normalizada protege a gravação entre caixas. Recibos legados com ID informado são consultados, e reenvios idempotentes recuperam a operação original. Recibos históricos sem referência comparável continuam com essa lacuna.

O cenário de API validou uma aceitação e um conflito HTTP 409 entre caixas, reenvio do original, rejeição de ID alterado e proteção de referência histórica. A verificação é manual. Integrações que enviem PIX precisam fornecer referência e confirmação compatíveis com o contrato atualizado.
