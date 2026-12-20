namespace ConfirmOrder

inductive Discount
  | fixed (amount : Nat)
  | percentage (percentage : Nat)
  deriving Repr, BEq

structure Coupon where
  expiresAt : Nat
  discount : Discount
  minOrderAmount : Option Nat := none
  deriving Repr, BEq

structure OrderInput where
  userId : String
  itemsTotal : Nat
  couponCode : Option String := none
  orderedAt : Nat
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
    (orderedAt expiresAt : Nat)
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

end ConfirmOrder
