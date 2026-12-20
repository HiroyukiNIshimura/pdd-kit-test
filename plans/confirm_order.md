Status: ready to prove

# confirm_order Specification

| Author | Tags |
|---|---|
| User: Hiroyuki Nishimura | confirm-order, lean, calculation |

# Summary

- **What it does:** It confirms an order with a discount, tax, and earned points or returns a named refusal.
- **Entrypoints:**
  - `confirmOrderCore`: Confirms an order from plain input and DB facts without performing I/O.

[Plan index](__plan__.md) · [Research](../research/confirm_order.md) · [Proof strategy](../research/confirm_order.md#proof-strategy)

```mermaid
flowchart LR
  Caller --> Shell[DB and I/O shell]
  Shell --> Core[confirmOrderCore]
  Core --> Success[ConfirmedOrder]
  Core --> Refusal[ConfirmError]
  Success --> Shell
  Refusal --> Shell
```

**Caption:** The caller reaches the DB and I/O shell. The shell passes plain facts to the Lean core.
The core returns a result or refusal.

The core accepts bounded item totals and valid coupon facts. It returns only a result or named refusal.
It does not parse ISO 8601 text or perform DB writes.

## Decisions

- **ISO timestamps:** The core uses signed integer timestamps; the I/O shell parses ISO 8601 text.
- **Timestamp unit:** The I/O shell maps ISO 8601 text to signed epoch milliseconds.
- **Timezone policy:** ISO 8601 text must include `Z` or a numeric offset.
- **Timestamp precision:** ISO 8601 text allows at most three fractional-second digits.
- **Implementation scope:** Lean proves the pure core. It does not prove the existing TypeScript shell calls this core.
- **Fixed discounts:** The applied discount cannot exceed the item total.
- **Fractional values:** The core truncates percentage discounts, tax, and points by natural-number division.
- **Percentage rate:** The core assumes an integer percentage from 0 through 100.
- **DB effects:** The I/O shell commits or rolls back all writes in one transaction.
- **Answer:** Matches my intent. [Chat link](pdd-chat:pk99a9ef37?at=2026-12-20T07%3A53%3A00.931Z&copilot=5d11f5cf-eb90-477f-9ff1-934e6106ac83)
- **Proof approval:** The engineer explicitly approved this plan for proof.
- **Revised proof approval:** The engineer approved the timezone-required revised plan for proof.

# Entrypoints

## 1. `confirmOrderCore`

- **Description:** Confirms an order from plain input and DB facts without performing I/O.

### Formal Spec

<details>
<summary>Formal spec</summary>

[ConfirmOrder/Basic.lean:87-130](https://github.com/HiroyukiNIshimura/pdd-kit-test/blob/27502e9e18698233fb06d6aaee4d11cd5478fae8/ConfirmOrder/Basic.lean#L87-L130)

```lean
-- proposed
def confirmOrderCore
    (input : OrderInput)
    (userExists : Bool)
    (coupon : Option Coupon)
    (couponUsed : Bool) :
    Except ConfirmError ConfirmedOrder
```

</details>

### Invariants

<details>
<summary>Input bounds reject values outside the order domain.</summary>

```mermaid
flowchart LR
  Amount[itemsTotal] --> InRange[1 to 10000000]
  Amount --> Outside[Outside range]
  Outside --> Refuse[ValidationError]
```

**Caption:** One item to ten million items are in range. Outside values reach ValidationError.

**Formal spec**

[ConfirmOrder/Basic.lean:52-53](https://github.com/HiroyukiNIshimura/pdd-kit-test/blob/27502e9e18698233fb06d6aaee4d11cd5478fae8/ConfirmOrder/Basic.lean#L52-L53)

```lean
-- proposed
def validInput (itemsTotal : Nat) : Bool :=
  1 ≤ itemsTotal ∧ itemsTotal ≤ 10000000
```

**Tests**

<details>
<summary>Scenario: one item unit has the minimum amount</summary>

```gherkin
@test @planned @spot_min_items
Scenario: one item unit has the minimum amount
  Given items_total is 1
  When confirmOrderCore receives a valid user
  Then final_amount is 1
```

</details>

<details>
<summary>Scenario: ten million yen is the maximum amount</summary>

```gherkin
@test @planned @spot_max_items
Scenario: ten million yen is the maximum amount
  Given items_total is 10000000
  When confirmOrderCore receives a valid user
  Then the result stays in the order domain
```

</details>

</details>

<details>
<summary>A fixed discount cannot reduce the taxable amount below zero.</summary>

```mermaid
flowchart LR
  Items[500 items] --> Coupon[1000 fixed discount]
  Coupon --> Applied[500 applied discount]
  Applied --> Taxable[0 taxable amount]
```

**Caption:** A 1000 fixed discount on 500 items applies 500. The taxable amount becomes 0.

**Formal spec**

[ConfirmOrder/Basic.lean:55-56](https://github.com/HiroyukiNIshimura/pdd-kit-test/blob/27502e9e18698233fb06d6aaee4d11cd5478fae8/ConfirmOrder/Basic.lean#L55-L56)

```lean
-- proposed
def fixedDiscount (itemsTotal discountAmount : Nat) : Nat :=
  min itemsTotal discountAmount
```

**Tests**

<details>
<summary>Scenario: a fixed discount exceeds the item total</summary>

```gherkin
@test @planned @spot_fixed_cap
Scenario: a fixed discount exceeds the item total
  Given items_total is 500
  And fixed discount is 1000
  When confirmOrderCore applies the coupon
  Then discount_amount is 500
  And final_amount is 0
```

</details>

</details>

<details>
<summary>Percentage discounts and tax amounts truncate fractions downward.</summary>

```mermaid
flowchart LR
  Items[5000] --> Discount[500 discount]
  Discount --> Taxable[4500 taxable]
  Taxable --> Tax[450 tax]
  Tax --> Final[4950 final]
```

**Caption:** The 10 percent discount gives 500. The 10 percent tax gives 450. The final amount is 4950.

**Formal spec**

[ConfirmOrder/Basic.lean:58-71](https://github.com/HiroyukiNIshimura/pdd-kit-test/blob/27502e9e18698233fb06d6aaee4d11cd5478fae8/ConfirmOrder/Basic.lean#L58-L71)

```lean
-- proposed
def percentageDiscount (itemsTotal percentage : Nat) : Nat :=
  itemsTotal * percentage / 100

def taxAmount (taxableAmount : Nat) : Nat :=
  taxableAmount * 10 / 100
```

**Tests**

<details>
<summary>Scenario: a ten percent discount precedes ten percent tax</summary>

```gherkin
@test @planned @spot_percentage_tax
Scenario: a ten percent discount precedes ten percent tax
  Given items_total is 5000
  And percentage discount is 10
  When confirmOrderCore calculates the result
  Then discount_amount is 500
  And final_amount is 4950
```

</details>

</details>

<details>
<summary>Earned points equal one percent of the final amount with fractions truncated.</summary>

```mermaid
flowchart LR
  Final[4950 final amount] --> Points[49 points]
```

**Caption:** The core divides 4950 by 100 and keeps 49 whole points.

**Formal spec**

[ConfirmOrder/Basic.lean:73-74](https://github.com/HiroyukiNIshimura/pdd-kit-test/blob/27502e9e18698233fb06d6aaee4d11cd5478fae8/ConfirmOrder/Basic.lean#L73-L74)

```lean
-- proposed
def earnedPoints (finalAmount : Nat) : Nat :=
  finalAmount / 100
```

**Tests**

<details>
<summary>Scenario: a fractional point is truncated</summary>

```gherkin
@test @planned @spot_points_floor
Scenario: a fractional point is truncated
  Given final_amount is 4950
  When confirmOrderCore calculates earned points
  Then earned_points is 49
```

</details>

</details>

<details>
<summary>An expired or unusable coupon produces InvalidCoupon.</summary>

```mermaid
flowchart LR
  Coupon[Coupon facts] --> Expired[Expired or below minimum]
  Coupon --> Used[Already used]
  Coupon --> Valid[Valid and unused]
  Expired --> Refuse[InvalidCoupon]
  Used --> Refuse
  Valid --> Apply[Apply discount]
```

**Caption:** One coupon rule failure produces InvalidCoupon. A valid and unused coupon applies its discount.

**Formal spec**

[ConfirmOrder/Basic.lean:76-85](https://github.com/HiroyukiNIshimura/pdd-kit-test/blob/27502e9e18698233fb06d6aaee4d11cd5478fae8/ConfirmOrder/Basic.lean#L76-L85)

```lean
-- proposed
def couponValid
    (orderedAt expiresAt : Int)
    (itemsTotal : Nat)
    (minOrderAmount : Option Nat)
    (couponUsed : Bool) : Bool :=
  orderedAt ≤ expiresAt ∧
  (match minOrderAmount with
   | none => true
   | some minimum => itemsTotal ≥ minimum) ∧
  !couponUsed
```

**Tests**

<details>
<summary>Scenario: the order is below the coupon minimum</summary>

```gherkin
@test @planned @spot_coupon_minimum
Scenario: the order is below the coupon minimum
  Given items_total is 2999
  And coupon minimum is 3000
  When confirmOrderCore validates the coupon
  Then InvalidCoupon is returned
```

</details>

</details>

<details>
<summary>Database effects are committed once and rolled back on failure.</summary>

```mermaid
flowchart LR
  Core[Core result] --> Refusal[No writes]
  Core --> Success[One transaction]
  Success --> Commit[All writes commit]
  Success --> Rollback[One write fails: all writes roll back]
```

**Caption:** Refusals cause no writes. Success uses one commit or rollback transaction.

**Tests**

<details>
<summary>Scenario: saving a point or order fails</summary>

```gherkin
@unit @planned
Scenario: saving a point or order fails
  Given a valid order
  And a DB write fails
  When the shell runs the transaction
  Then no coupon use, point award, or order is committed
```

</details>

</details>

# Glossary

<details>
<summary>Glossary</summary>

Shared vocabulary for humans and agents.

## Order terms

**OrderInput**:
Item total, optional coupon code, and order timestamp.

**Coupon**:
Expiry, fixed or percentage discount, and optional minimum order.

**ConfirmedOrder**:
Final amount and earned points.

**confirmOrderCore**:
Pure calculation and refusal function.

**InvalidCoupon**:
Coupon missing, expired, already used, or below its minimum.

## Relationships

- `confirmOrderCore` returns `ConfirmedOrder` only after input and coupon validation.

## Flagged ambiguities

- No ambiguity is resolved from the existing specification.

## Trusted Computing Base

**ISO 8601 parser** *(assumed)*:
Maps caller text to one integer timestamp.
→ [the parser contract](https://github.com/HiroyukiNIshimura/pdd-kit-test/blob/27502e9e18698233fb06d6aaee4d11cd5478fae8/docs/spec.md#L9-L30)

**DB transaction** *(assumed)*:
Commits all writes together or rolls every write back.
→ [the transaction contract](https://github.com/HiroyukiNIshimura/pdd-kit-test/blob/894b7aa1ace3b7b6bf426588fc35800585cd2614/src/confirm_order.ts#L161-L210)

</details>
