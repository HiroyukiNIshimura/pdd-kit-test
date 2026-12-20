import assert from "node:assert/strict";
import { test } from "node:test";
import {
  confirm_order,
  DatabaseError,
  InvalidCouponError,
  NotFound,
  ValidationError,
  type ConfirmOrderInput,
  type Coupon,
  type OrderDatabase,
  type OrderRecord,
  type OrderTransaction,
} from "./confirm_order.ts";

const input = {
  user_id: "user123",
  items_total: 5000,
  ordered_at: "2026-12-20T12:00:00Z",
};

function createDatabase(options: {
  coupon?: Coupon | null;
  userExists?: boolean;
  couponUsed?: boolean;
  failOnSave?: boolean;
} = {}): {
  database: OrderDatabase;
  orders: OrderRecord[];
  pointAwards: number[];
  couponUses: number;
} {
  const orders: OrderRecord[] = [];
  const pointAwards: number[] = [];
  let couponUses = 0;
  const tx: OrderTransaction = {
    async userExists() {
      return options.userExists ?? true;
    },
    async getCoupon() {
      return options.coupon ?? null;
    },
    async recordCouponUse() {
      if (options.couponUsed || couponUses > 0) return false;
      couponUses += 1;
      return true;
    },
    async recordPoints(_userId, points) {
      pointAwards.push(points);
    },
    async saveOrder(order) {
      if (options.failOnSave) throw new Error("write failed");
      orders.push(order);
    },
  };
  return {
    database: {
      async transaction(work) {
        const orderCount = orders.length;
        const pointCount = pointAwards.length;
        const couponUseCount = couponUses;
        try {
          return await work(tx);
        } catch (error) {
          orders.length = orderCount;
          pointAwards.length = pointCount;
          couponUses = couponUseCount;
          throw error;
        }
      },
    },
    orders,
    pointAwards,
    get couponUses() {
      return couponUses;
    },
  };
}

test("confirms an order with floor rounding and persists its records", async () => {
  const coupon: Coupon = {
    expires_at: "2026-12-31T23:59:59Z",
    discount: { type: "percentage", percentage: 10 },
  };
  const db = createDatabase({ coupon });

  const result = await confirm_order({ ...input, coupon_code: "SAVE2026" }, db.database);

  assert.deepEqual(result, { final_amount: 4950, earned_points: 49 });
  assert.equal(db.couponUses, 1);
  assert.deepEqual(db.pointAwards, [49]);
  assert.deepEqual(db.orders[0], {
    user_id: "user123",
    items_total: 5000,
    discount_amount: 500,
    final_amount: 4950,
    coupon_code: "SAVE2026",
    ordered_at: input.ordered_at,
  });
});

test("confirms an order without a coupon", async () => {
  const db = createDatabase();
  const result = await confirm_order(input, db.database);

  assert.deepEqual(result, { final_amount: 5500, earned_points: 55 });
  assert.equal(db.orders[0].coupon_code, null);
});

test("truncates fractional tax and points", async () => {
  const db = createDatabase();
  const result = await confirm_order(
    { ...input, items_total: 101 },
    db.database,
  );

  assert.deepEqual(result, { final_amount: 111, earned_points: 1 });
});

test("applies fixed discounts without reducing the order below zero", async () => {
  const db = createDatabase({
    coupon: {
      expires_at: "2026-12-31T23:59:59Z",
      discount: { type: "fixed", amount: 1000 },
    },
  });
  const result = await confirm_order({ ...input, coupon_code: "SAVE2026" }, db.database);

  assert.deepEqual(result, { final_amount: 4400, earned_points: 44 });
  assert.equal(db.orders[0].discount_amount, 1000);

  const cappedDb = createDatabase({
    coupon: {
      expires_at: "2026-12-31T23:59:59Z",
      discount: { type: "fixed", amount: 1000 },
    },
  });
  const cappedResult = await confirm_order(
    { ...input, items_total: 500, coupon_code: "SAVE2026" },
    cappedDb.database,
  );
  assert.deepEqual(cappedResult, { final_amount: 0, earned_points: 0 });
  assert.equal(cappedDb.orders[0].discount_amount, 500);
});

test("rejects malformed inputs before opening a transaction", async () => {
  let transactionStarted = false;
  const database: OrderDatabase = {
    async transaction<T>(): Promise<T> {
      transactionStarted = true;
      throw new Error("transaction should not start for invalid input");
    },
  };

  await assert.rejects(
    confirm_order({ ...input, items_total: 0 }, database),
    ValidationError,
  );
  await assert.rejects(
    confirm_order({ ...input, ordered_at: "not-an-iso-date" }, database),
    ValidationError,
  );
  await assert.rejects(
    confirm_order({ ...input, ordered_at: "2026-12-20T12:00:00" }, database),
    ValidationError,
  );
  await assert.rejects(
    confirm_order({ ...input, ordered_at: "2026-12-20T12:00:00.0001Z" }, database),
    ValidationError,
  );
  await assert.rejects(
    confirm_order({ ...input, ordered_at: "2026-12-20T12:00:00+23:59" }, database),
    ValidationError,
  );
  await assert.rejects(
    confirm_order({ ...input, ordered_at: "2026-02-29T12:00:00Z" }, database),
    ValidationError,
  );
  await assert.rejects(
    confirm_order({ ...input, coupon_code: "bad" }, database),
    ValidationError,
  );
  assert.equal(transactionStarted, false);
});

test("accepts ISO 8601 year zero and numeric offsets", async () => {
  const db = createDatabase({
    coupon: {
      expires_at: "2026-12-20T12:00:00Z",
      discount: { type: "fixed", amount: 1000 },
    },
  });
  const result = await confirm_order(
    {
      ...input,
      ordered_at: "2026-12-20T14:00:00+02:00",
      coupon_code: "SAVE2026",
    },
    db.database,
  );
  assert.deepEqual(result, { final_amount: 4400, earned_points: 44 });

  const yearZeroDb = createDatabase();
  const yearZeroResult = await confirm_order(
    { ...input, ordered_at: "0000-02-29T12:00:00Z" },
    yearZeroDb.database,
  );
  assert.deepEqual(yearZeroResult, { final_amount: 5500, earned_points: 55 });
});

test("rejects missing users and invalid coupons", async () => {
  await assert.rejects(
    confirm_order(input, createDatabase({ userExists: false }).database),
    NotFound,
  );
  await assert.rejects(
    confirm_order({ ...input, coupon_code: "MISSING1" }, createDatabase().database),
    InvalidCouponError,
  );
  await assert.rejects(
    confirm_order(
      { ...input, coupon_code: "SAVE2026" },
      createDatabase({
        coupon: {
          expires_at: "2026-12-31T23:59:59Z",
          discount: { type: "percentage", percentage: 101 },
        },
      }).database,
    ),
    InvalidCouponError,
  );
});

test("rejects expired, below-minimum, and concurrently claimed coupons", async () => {
  const discount = { type: "fixed", amount: 1000 } as const;
  await assert.rejects(
    confirm_order(
      { ...input, coupon_code: "SAVE2026" },
      createDatabase({
        coupon: { expires_at: "2026-12-19T23:59:59Z", discount },
      }).database,
    ),
    InvalidCouponError,
  );
  await assert.rejects(
    confirm_order(
      { ...input, items_total: 2999, coupon_code: "SAVE2026" },
      createDatabase({
        coupon: {
          expires_at: "2026-12-31T23:59:59Z",
          discount,
          min_order_amount: 3000,
        },
      }).database,
    ),
    InvalidCouponError,
  );
  await assert.rejects(
    confirm_order(
      { ...input, coupon_code: "SAVE2026" },
      createDatabase({
        coupon: { expires_at: "2026-12-31T23:59:59Z", discount },
        couponUsed: true,
      }).database,
    ),
    InvalidCouponError,
  );
});

test("wraps persistence failures in DatabaseError", async () => {
  const db = createDatabase({ failOnSave: true });
  await assert.rejects(
    confirm_order(input, db.database),
    (error: unknown) =>
      error instanceof DatabaseError && error.cause instanceof Error,
  );
  assert.equal(db.orders.length, 0);
  assert.equal(db.pointAwards.length, 0);
  assert.equal(db.couponUses, 0);
});

test("rolls back coupon use and points when save fails", async () => {
  const db = createDatabase({
    failOnSave: true,
    coupon: {
      expires_at: "2026-12-31T23:59:59Z",
      discount: { type: "fixed", amount: 1000 },
    },
  });
  await assert.rejects(
    confirm_order({ ...input, coupon_code: "SAVE2026" }, db.database),
    DatabaseError,
  );
  assert.equal(db.orders.length, 0);
  assert.equal(db.pointAwards.length, 0);
  assert.equal(db.couponUses, 0);
});

test("snapshots input before asynchronous database work", async () => {
  const db = createDatabase();
  const mutableInput = { ...input };
  const mutatingDatabase: OrderDatabase = {
    async transaction<T>(work: (tx: OrderTransaction) => Promise<T>): Promise<T> {
      mutableInput.items_total = 0;
      mutableInput.user_id = "changed";
      return db.database.transaction(work);
    },
  };

  const result = await confirm_order(mutableInput, mutatingDatabase);

  assert.deepEqual(result, { final_amount: 5500, earned_points: 55 });
  assert.equal(db.orders[0].items_total, 5000);
  assert.equal(db.orders[0].user_id, "user123");
});

test("reads plain input fields before validation", async () => {
  let readCount = 0;
  const accessorInput = {
    get user_id() {
      return "user123";
    },
    get items_total() {
      readCount += 1;
      return readCount === 1 ? 5000 : 0;
    },
    get coupon_code() {
      return null;
    },
    get ordered_at() {
      return input.ordered_at;
    },
  } satisfies ConfirmOrderInput;
  const db = createDatabase();

  const result = await confirm_order(accessorInput, db.database);

  assert.deepEqual(result, { final_amount: 5500, earned_points: 55 });
  assert.equal(db.orders[0].items_total, 5000);
});

test("rejects null input with ValidationError", async () => {
  const db = createDatabase();
  await assert.rejects(
    confirm_order(null as unknown as ConfirmOrderInput, db.database),
    ValidationError,
  );
});
