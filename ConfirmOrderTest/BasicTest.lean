import ConfirmOrder

open ConfirmOrder

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 5000, orderedAt := 1766217600 }
  true none false with
  | Except.ok r => r.finalAmount == 5500 && r.earnedPoints == 55
  | _ => false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 5000,
    couponCode := some "SAVE2026", orderedAt := 1766217600 }
  true
  (some {
    expiresAt := 1767225600
    discount := Discount.percentage 10
  })
  false with
  | Except.ok r => r.finalAmount == 4950 && r.earnedPoints == 49
  | _ => false)

#guard (couponValid (-62162078400000) 1766217600000 5000 none false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 500,
    couponCode := some "SAVE2026", orderedAt := 1766217600 }
  true
  (some {
    expiresAt := 1767225600
    discount := Discount.fixed 1000
  })
  false with
  | Except.ok r => r.finalAmount == 0 && r.earnedPoints == 0
  | _ => false)

#guard (match confirmOrderCore
  { userId := "bad id", itemsTotal := 5000, orderedAt := 1766217600 }
  true none false with
  | Except.error ConfirmError.validation => true
  | _ => false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 5000,
    couponCode := some "bad", orderedAt := 1766217600 }
  false none false with
  | Except.error ConfirmError.validation => true
  | _ => false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 10000000, orderedAt := 1766217600 }
  true none false with
  | Except.ok r => r.finalAmount == 11000000 && r.earnedPoints == 110000
  | _ => false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 5000,
    couponCode := some "SAVE2026", orderedAt := 1766217600 }
  false none false with
  | Except.error ConfirmError.notFound => true
  | _ => false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 5000,
    couponCode := some "SAVE2026", orderedAt := 1766217600 }
  true
  (some {
    expiresAt := 1767225600
    discount := Discount.percentage 101
  })
  false with
  | Except.error ConfirmError.invalidCoupon => true
  | _ => false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 1, orderedAt := 1766217600 }
  true none false with
  | Except.ok r => r.finalAmount == 1 && r.earnedPoints == 0
  | _ => false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 10000001, orderedAt := 1766217600 }
  true none false with
  | Except.error ConfirmError.validation => true
  | _ => false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 101, orderedAt := 1766217600 }
  true none false with
  | Except.ok r => r.finalAmount == 111 && r.earnedPoints == 1
  | _ => false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 5000,
    couponCode := some "SAVE2026", orderedAt := 1766217600 }
  true
  (some {
    expiresAt := 1767225600
    discount := Discount.percentage 10
  })
  false with
  | Except.ok r => r.finalAmount == 4950 && r.earnedPoints == 49
  | _ => false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 5000,
    couponCode := some "SAVE2026", orderedAt := 1766217600 }
  true
  (some {
    expiresAt := 1766217600
    discount := Discount.fixed 1000
  })
  false with
  | Except.ok r => r.finalAmount == 4400 && r.earnedPoints == 44
  | _ => false)

#guard (match confirmOrderCore
  { userId := "user123", itemsTotal := 2999,
    couponCode := some "SAVE2026", orderedAt := 1766217600 }
  true
  (some {
    expiresAt := 1767225600
    discount := Discount.fixed 1000
    minOrderAmount := some 3000
  })
  false with
  | Except.error ConfirmError.invalidCoupon => true
  | _ => false)
