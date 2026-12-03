# Estoque

A conferência de lote agora registra o ajuste com referência à contagem na mesma transação. Contagens iguais preservam o histórico sem criar outro movimento. As regressões cobrem saldo fracionário e rollback, inclusive quando o cadastro legado do insumo não tem nome.
