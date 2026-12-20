export interface ConfirmOrderInput {
  user_id: string;
  items_total: number;
  coupon_code?: string | null;
  ordered_at: string;
}

export interface ConfirmOrderResult {
  final_amount: number;
  earned_points: number;
}

export type CouponDiscount =
  | { type: "fixed"; amount: number }
  | { type: "percentage"; percentage: number };

export interface Coupon {
  expires_at: string;
  discount: CouponDiscount;
  min_order_amount?: number;
}

export interface OrderRecord {
  user_id: string;
  items_total: number;
  discount_amount: number;
  final_amount: number;
  coupon_code: string | null;
  ordered_at: string;
}

export interface OrderTransaction {
  userExists(userId: string): Promise<boolean>;
  getCoupon(code: string): Promise<Coupon | null>;
  /** Atomically records usage, returning false if this user already redeemed the coupon. */
  recordCouponUse(userId: string, code: string): Promise<boolean>;
  recordPoints(userId: string, points: number, orderedAt: string): Promise<void>;
  saveOrder(order: OrderRecord): Promise<void>;
}

export interface OrderDatabase {
  /** Runs work atomically and rolls back all writes if the callback rejects. */
  transaction<T>(work: (tx: OrderTransaction) => Promise<T>): Promise<T>;
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export class NotFound extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFound";
  }
}

export class InvalidCouponError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidCouponError";
  }
}

export class DatabaseError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DatabaseError";
  }
}

const USER_ID_PATTERN = /^[A-Za-z0-9]{1,20}$/;
const COUPON_CODE_PATTERN = /^[A-Z0-9]{8}$/;
const ISO_DATETIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/;

function parseIsoDateTime(value: string): number | null {
  const match = ISO_DATETIME_PATTERN.exec(value);
  if (!match) return null;

  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , , offsetHourText, offsetMinuteText] =
    match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthLengths = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const daysInMonth = monthLengths[month - 1];

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  if (offsetHourText !== undefined) {
    const offsetHour = Number(offsetHourText);
    const offsetMinute = Number(offsetMinuteText);
    if (
      offsetHour > 14 ||
      (offsetHour === 14 && offsetMinute > 0) ||
      offsetMinute > 59
    ) return null;
  }

  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function validateInput(input: ConfirmOrderInput): void {
  if (!input || typeof input !== "object") {
    throw new ValidationError("Input must be an object");
  }
  if (typeof input.user_id !== "string" || !USER_ID_PATTERN.test(input.user_id)) {
    throw new ValidationError("user_id must match /^[A-Za-z0-9]{1,20}$/");
  }
  if (
    !Number.isInteger(input.items_total) ||
    input.items_total < 1 ||
    input.items_total > 10_000_000
  ) {
    throw new ValidationError("items_total must be an integer from 1 to 10000000");
  }
  if (
    input.coupon_code !== undefined &&
    input.coupon_code !== null &&
    (typeof input.coupon_code !== "string" || !COUPON_CODE_PATTERN.test(input.coupon_code))
  ) {
    throw new ValidationError("coupon_code must match /^[A-Z0-9]{8}$/");
  }
  if (typeof input.ordered_at !== "string" || parseIsoDateTime(input.ordered_at) === null) {
    throw new ValidationError("ordered_at must be a valid ISO 8601 date-time");
  }
}

function calculateDiscount(coupon: Coupon, itemsTotal: number): number {
  const { discount } = coupon;
  if (
    (discount.type === "fixed" &&
      (!Number.isInteger(discount.amount) || discount.amount < 0)) ||
    (discount.type === "percentage" &&
      (!Number.isInteger(discount.percentage) ||
        discount.percentage < 0 ||
        discount.percentage > 100))
  ) {
    throw new InvalidCouponError("Coupon contains an invalid discount");
  }

  const amount =
    discount.type === "fixed"
      ? discount.amount
      : Math.floor((itemsTotal * discount.percentage) / 100);
  return Math.min(itemsTotal, amount);
}

export async function confirm_order(
  input: ConfirmOrderInput,
  database: OrderDatabase,
): Promise<ConfirmOrderResult> {
  if (!input || typeof input !== "object") {
    throw new ValidationError("Input must be an object");
  }
  const snapshot = {
    userId: input.user_id,
    itemsTotal: input.items_total,
    couponCode: input.coupon_code ?? null,
    orderedAt: input.ordered_at,
  };
  validateInput({
    user_id: snapshot.userId,
    items_total: snapshot.itemsTotal,
    coupon_code: snapshot.couponCode,
    ordered_at: snapshot.orderedAt,
  });

  try {
    return await database.transaction(async (tx) => {
      if (!(await tx.userExists(snapshot.userId))) {
        throw new NotFound(`User ${snapshot.userId} does not exist`);
      }

      let discountAmount = 0;
      const couponCode = snapshot.couponCode;

      if (couponCode !== null) {
        const coupon = await tx.getCoupon(couponCode);
        const orderedAt = parseIsoDateTime(snapshot.orderedAt);
        const expiresAt = coupon && parseIsoDateTime(coupon.expires_at);

        if (
          !coupon ||
          expiresAt === null ||
          orderedAt === null ||
          orderedAt > expiresAt ||
          (coupon.min_order_amount !== undefined &&
            (!Number.isInteger(coupon.min_order_amount) ||
              coupon.min_order_amount < 0 ||
              snapshot.itemsTotal < coupon.min_order_amount))
        ) {
          throw new InvalidCouponError(`Coupon ${couponCode} is not valid for this order`);
        }

        discountAmount = calculateDiscount(coupon, snapshot.itemsTotal);
        if (!(await tx.recordCouponUse(snapshot.userId, couponCode))) {
          throw new InvalidCouponError(`Coupon ${couponCode} has already been used`);
        }
      }

      const taxableAmount = snapshot.itemsTotal - discountAmount;
      const finalAmount = taxableAmount + Math.floor((taxableAmount * 10) / 100);
      const earnedPoints = Math.floor(finalAmount / 100);

      await tx.recordPoints(snapshot.userId, earnedPoints, snapshot.orderedAt);
      await tx.saveOrder({
        user_id: snapshot.userId,
        items_total: snapshot.itemsTotal,
        discount_amount: discountAmount,
        final_amount: finalAmount,
        coupon_code: couponCode,
        ordered_at: snapshot.orderedAt,
      });

      return { final_amount: finalAmount, earned_points: earnedPoints };
    });
  } catch (error) {
    if (
      error instanceof ValidationError ||
      error instanceof NotFound ||
      error instanceof InvalidCouponError ||
      error instanceof DatabaseError
    ) {
      throw error;
    }
    throw new DatabaseError("Failed to confirm order", { cause: error });
  }
}
