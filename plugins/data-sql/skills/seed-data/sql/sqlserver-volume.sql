-- Many rows for the example schema, for query plans and load tests. The same rows every time: nothing is random, and the clock is fixed.
-- GENERATE_SERIES needs SQL Server 2022.
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON; -- filtered indexes need it, and sqlcmd turns it off
INSERT INTO customers (email, name, created_at)
SELECT CONCAT('customer', value, '@example.com'), CONCAT('Customer ', value), DATEADD(minute, value, CAST('2026-01-01' AS datetime2))
FROM GENERATE_SERIES(1, 20000);

INSERT INTO products (sku, name, price, currency)
SELECT CONCAT('SKU-', FORMAT(value, '00000')), CONCAT('Product ', value), value % 500 + 0.99, 'EUR'
FROM GENERATE_SERIES(1, 1000);

-- Real data is uneven: a few customers have most of the orders. An even distribution hides bad plans.
INSERT INTO orders (customer_id, status, placed_at, cancelled_at)
SELECT c.id, x.status, x.at, IIF(x.status = 'cancelled', DATEADD(hour, 1, x.at), NULL)
FROM GENERATE_SERIES(1, 200000) n
CROSS APPLY (
  SELECT CASE WHEN n.value % 100 < 90 THEN 'shipped' WHEN n.value % 100 < 96 THEN 'paid' WHEN n.value % 100 < 98 THEN 'open' ELSE 'cancelled' END AS status,
    DATEADD(minute, 2 * n.value, CAST('2026-01-01' AS datetime2)) AS at,
    CONCAT('customer', 1 + CAST(FLOOR(20000 * POWER((CAST(n.value AS bigint) * 7919 % 200000) / 200000e0, 3)) AS int), '@example.com') AS email
) x
JOIN customers c ON c.email = x.email AND c.deleted_at IS NULL;

INSERT INTO order_lines (order_id, line_no, product_id, quantity, unit_price)
SELECT o.id, l.no, p.id, 1 + (o.id + l.no) % 3, p.price
FROM orders o
CROSS JOIN (VALUES (1), (2)) l (no)
JOIN products p ON p.sku = CONCAT('SKU-', FORMAT(1 + (o.id * 31 + l.no * 17) % 1000, '00000'));

EXEC sp_updatestats; -- without fresh statistics the plans say nothing
