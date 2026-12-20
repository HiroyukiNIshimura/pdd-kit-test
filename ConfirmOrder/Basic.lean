namespace ConfirmOrder

inductive Discount
  | fixed (amount : Nat)
  | percentage (percentage : Nat)
  deriving Repr, BEq

structure Coupon where
  expiresAt : Int
  discount : Discount
  minOrderAmount : Option Nat := none
  deriving Repr, BEq

structure OrderInput where
  userId : String
  itemsTotal : Nat
  couponCode : Option String := none
  orderedAt : Int
  deriving Repr, BEq

structure ConfirmedOrder where
  finalAmount : Nat
  earnedPoints : Nat
  deriving Repr, BEq

inductive ConfirmError
  | validation
  | notFound
  | invalidCoupon
  | database
  deriving Repr, BEq

def isAsciiDigit (c : Char) : Bool :=
  '0' ≤ c ∧ c ≤ '9'

def isAsciiUpper (c : Char) : Bool :=
  'A' ≤ c ∧ c ≤ 'Z'

def isAsciiLower (c : Char) : Bool :=
  'a' ≤ c ∧ c ≤ 'z'

def validUserId (userId : String) : Bool :=
  1 ≤ userId.length ∧
  userId.length ≤ 20 ∧
  userId.toList.all (fun c =>
    isAsciiDigit c ∨ isAsciiUpper c ∨ isAsciiLower c)

def validCouponCode (couponCode : String) : Bool :=
  couponCode.length = 8 ∧
  couponCode.toList.all (fun c => isAsciiDigit c ∨ isAsciiUpper c)

def validInput (itemsTotal : Nat) : Bool :=
  1 ≤ itemsTotal ∧ itemsTotal ≤ 10000000

def fixedDiscount (itemsTotal discountAmount : Nat) : Nat :=
  min itemsTotal discountAmount

def percentageDiscount (itemsTotal percentage : Nat) : Nat :=
  itemsTotal * percentage / 100

def discountAmount (itemsTotal : Nat) (discount : Discount) : Option Nat :=
  match discount with
  | Discount.fixed amount => some (fixedDiscount itemsTotal amount)
  | Discount.percentage percentage =>
    if percentage ≤ 100 then
      some (percentageDiscount itemsTotal percentage)
    else
      none

def taxAmount (taxableAmount : Nat) : Nat :=
  taxableAmount * 10 / 100

def earnedPoints (finalAmount : Nat) : Nat :=
  finalAmount / 100

def couponValid
    (orderedAt expiresAt : Int)
    (itemsTotal : Nat)
    (minOrderAmount : Option Nat)
    (couponUsed : Bool) : Bool :=
  decide (orderedAt ≤ expiresAt) &&
  (match minOrderAmount with
   | none => true
   | some minimum => itemsTotal ≥ minimum) &&
  !couponUsed

def confirmOrderCore
    (input : OrderInput)
    (userExists : Bool)
    (coupon : Option Coupon)
    (couponUsed : Bool) :
    Except ConfirmError ConfirmedOrder :=
  if ¬ validInput input.itemsTotal then
    Except.error ConfirmError.validation
  else if ¬ validUserId input.userId then
    Except.error ConfirmError.validation
  else
    match input.couponCode with
    | none =>
      if ¬ userExists then
        Except.error ConfirmError.notFound
      else
        let taxableAmount := input.itemsTotal
        let finalAmount := taxableAmount + taxAmount taxableAmount
        Except.ok {
          finalAmount := finalAmount
          earnedPoints := earnedPoints finalAmount
        }
    | some couponCode =>
      if ¬ validCouponCode couponCode then
        Except.error ConfirmError.validation
      else if ¬ userExists then
        Except.error ConfirmError.notFound
      else
        match coupon with
        | none => Except.error ConfirmError.invalidCoupon
        | some coupon =>
          if ¬ couponValid input.orderedAt coupon.expiresAt input.itemsTotal
              coupon.minOrderAmount couponUsed then
            Except.error ConfirmError.invalidCoupon
          else
            match discountAmount input.itemsTotal coupon.discount with
            | none => Except.error ConfirmError.invalidCoupon
            | some discount =>
              let taxableAmount := input.itemsTotal - discount
              let finalAmount := taxableAmount + taxAmount taxableAmount
              Except.ok {
                finalAmount := finalAmount
                earnedPoints := earnedPoints finalAmount
              }

theorem fixedDiscount_le (itemsTotal discountAmount : Nat) :
    fixedDiscount itemsTotal discountAmount ≤ itemsTotal := by
  simp [fixedDiscount, Nat.min_le_left]

theorem percentageDiscount_le
    (itemsTotal percentage : Nat)
    (h : percentage ≤ 100) :
    percentageDiscount itemsTotal percentage ≤ itemsTotal := by
  unfold percentageDiscount
  calc
    itemsTotal * percentage / 100
      ≤ itemsTotal * 100 / 100 := by
        apply Nat.div_le_div_right
        exact Nat.mul_le_mul_left itemsTotal h
    _ = itemsTotal := by simp

theorem taxAmount_le_double (taxableAmount : Nat) :
    taxableAmount + taxAmount taxableAmount ≤ taxableAmount * 2 := by
  unfold taxAmount
  omega

theorem earnedPoints_le (finalAmount : Nat) :
    earnedPoints finalAmount ≤ finalAmount := by
  unfold earnedPoints
  exact Nat.div_le_self finalAmount 100

theorem noCoupon_success
    (itemsTotal : Nat)
    (hmin : 1 ≤ itemsTotal)
    (hmax : itemsTotal ≤ 10000000) :
    confirmOrderCore
      { userId := "user123"
        itemsTotal := itemsTotal
        orderedAt := 0 }
      true none false =
    Except.ok {
      finalAmount := itemsTotal + taxAmount itemsTotal
      earnedPoints := earnedPoints (itemsTotal + taxAmount itemsTotal)
    } := by
  have hu : validUserId "user123" = true := by decide
  have hi : validInput itemsTotal = true := by
    simp [validInput]
    exact ⟨hmin, hmax⟩
  simp [confirmOrderCore, hu, hi]

theorem fixedCoupon_success
    (itemsTotal discountAmountFixed : Nat)
    (hmin : 1 ≤ itemsTotal)
    (hmax : itemsTotal ≤ 10000000) :
    confirmOrderCore
      { userId := "user123"
        itemsTotal := itemsTotal
        couponCode := some "SAVE2026"
        orderedAt := 0 }
      true
      (some {
        expiresAt := 0
        discount := Discount.fixed discountAmountFixed
      })
      false =
    let taxableAmount := itemsTotal - fixedDiscount itemsTotal discountAmountFixed
    let finalAmount := taxableAmount + taxAmount taxableAmount
    Except.ok {
      finalAmount := finalAmount
      earnedPoints := earnedPoints finalAmount
    } := by
  have hu : validUserId "user123" = true := by decide
  have hc : validCouponCode "SAVE2026" = true := by decide
  have hi : validInput itemsTotal = true := by
    simp [validInput]
    exact ⟨hmin, hmax⟩
  have hv : couponValid 0 0 itemsTotal none false = true := by
    simp [couponValid]
  simp [confirmOrderCore, hu, hc, hi, hv, discountAmount]

theorem percentageCoupon_success
    (itemsTotal percentage : Nat)
    (hmin : 1 ≤ itemsTotal)
    (hmax : itemsTotal ≤ 10000000)
    (hpercentage : percentage ≤ 100) :
    confirmOrderCore
      { userId := "user123"
        itemsTotal := itemsTotal
        couponCode := some "SAVE2026"
        orderedAt := 0 }
      true
      (some {
        expiresAt := 0
        discount := Discount.percentage percentage
      })
      false =
    let taxableAmount := itemsTotal - percentageDiscount itemsTotal percentage
    let finalAmount := taxableAmount + taxAmount taxableAmount
    Except.ok {
      finalAmount := finalAmount
      earnedPoints := earnedPoints finalAmount
    } := by
  have hu : validUserId "user123" = true := by decide
  have hc : validCouponCode "SAVE2026" = true := by decide
  have hi : validInput itemsTotal = true := by
    simp [validInput]
    exact ⟨hmin, hmax⟩
  have hv : couponValid 0 0 itemsTotal none false = true := by
    simp [couponValid]
  simp [confirmOrderCore, hu, hc, hi, hv, discountAmount, hpercentage]

end ConfirmOrder
