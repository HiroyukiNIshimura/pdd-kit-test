# ConfirmOrder Plans

| Author | Tags |
|---|---|
| User: Hiroyuki Nishimura | confirm-order, lean, pricing |

# Summary

- This plan specifies the native Lean implementation of `confirm_order`.
- Shared order calculation behavior is owned by `ConfirmOrder.Basic`; DB effects remain outside Lean.

## Navigation

- [confirm_order](confirm_order.md)
- [Research index](../research/__research__.md)

## Scope

The implementation covers input bounds, coupon selection, discount rounding, consumption tax, earned points,
and refusal results. A DB transaction shell performs user lookup and writes.

## System

```text
Caller
  |
  v
DB/I/O shell
  | user, coupon, usage
  v
Lean confirmOrderCore
  | result or refusal
  v
DB/I/O shell -> transaction
```

**Caption:** Calls outside Lean read and write DB state. The Lean core proves the calculation and
acceptance rules from plain values.
