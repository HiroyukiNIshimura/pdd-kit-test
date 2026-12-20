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
- `src/confirm_order.test.ts` contains the public TypeScript cases, including rollback and invalid ISO cases.
- Round 3 repair aligned invalid coupon discounts with `InvalidCouponError` and changed tax, points, and
  percentage calculations to integer division matching the Lean natural-number formulas.
- The approved Lean targets pass with `lake --wfail build ConfirmOrder ConfirmOrderTest`.
- The public TypeScript tests pass with `npm test -- --test-reporter=spec`.
- TypeScript passes `npm run typecheck`.
- Round 9 passed both independent adversaries.
- `lake --wfail build ConfirmOrder ConfirmOrderTest` passed with 13 jobs.
- `npm test -- --test-reporter=spec` passed 13 tests.
- `npm run typecheck` passed.
- No `sorry`, `admit`, or `axiom` matches were found in the scoped Lean modules.
- The existing LemmaScript probe refuses classes, regex constants, async, and throws.

## Assumptions

- ISO 8601 parsing returns an integer timestamp.
- `10` percent tax and `1` percent points are exact integer ratios.
- DB lookup, write, and rollback implement the transaction contract.
