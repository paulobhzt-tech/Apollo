"""Allocate an amount in cents while preserving the total."""
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal


def money_cents(amount) -> int:
    return int((Decimal(str(amount)) * 100).to_integral_value(rounding=ROUND_HALF_UP))


def allocate_cents(total: int, mode: Literal["equal", "percentage", "amount"],
                   values: list[int]) -> list[int]:
    if total <= 0:
        raise ValueError("Selecione consumo com saldo positivo.")
    if mode == "amount":
        if any(value <= 0 for value in values) or sum(values) != total:
            raise ValueError("Os valores devem ser positivos e somar o total em centavos.")
        return values
    if mode == "percentage" and (any(value <= 0 for value in values) or sum(values) != 10_000):
        raise ValueError("Os percentuais devem ser positivos e somar 100%.")
    weights = [1] * len(values) if mode == "equal" else values
    denominator = sum(weights)
    portions = [divmod(total * weight, denominator) for weight in weights]
    shares = [base for base, _ in portions]
    order = sorted(range(len(portions)), key=lambda index: -portions[index][1])
    for index in order[:total - sum(shares)]:
        shares[index] += 1
    if any(share <= 0 for share in shares):
        raise ValueError("O valor é insuficiente para atribuir um centavo a cada participante.")
    return shares
