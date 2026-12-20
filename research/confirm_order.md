# confirm_order Proof Strategy

| Author | Tags |
|---|---|
| User: Hiroyuki Nishimura | confirm-order, lean, proof |

# Summary

This page describes how [confirm_order](../plans/confirm_order.md) maps `docs/spec.md` into Lean.

## Proof Strategy

The pure core uses natural-number arithmetic and a sum type for refusals. Theorems prove bounds, cap behavior,
truncation, and coupon acceptance. A separate I/O shell supplies DB facts and performs the transaction.

## Evidence

- `docs/spec.md` defines the public behavior.
- `src/confirm_order.test.ts` contains seven existing cases.
- The existing LemmaScript probe refuses classes, regex constants, async, and throws.

## Assumptions

- ISO 8601 parsing returns an integer timestamp.
- `10` percent tax and `1` percent points are exact integer ratios.
- DB lookup, write, and rollback implement the transaction contract.
