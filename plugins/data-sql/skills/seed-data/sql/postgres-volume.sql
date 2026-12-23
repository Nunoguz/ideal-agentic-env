-- Many rows for the example schema, for query plans and load tests. The same rows every time: nothing is random, and the clock is fixed.
insert into customers (email, name, created_at)
select 'customer' || n || '@example.com', 'Customer ' || n, timestamptz '2026-01-01 00:00Z' + n * interval '1 minute'
from generate_series(1, 20000) n;

insert into products (sku, name, price, currency)
select 'SKU-' || lpad(n::text, 5, '0'), 'Product ' || n, (n % 500) + 0.99, 'EUR'
from generate_series(1, 1000) n;

-- Real data is uneven: a few customers have most of the orders. An even distribution hides bad plans.
insert into orders (customer_id, status, placed_at, cancelled_at)
select c.id, x.status, x.at, case when x.status = 'cancelled' then x.at + interval '1 hour' end
from generate_series(1, 200000) n
cross join lateral (
  select case when n % 100 < 90 then 'shipped' when n % 100 < 96 then 'paid' when n % 100 < 98 then 'open' else 'cancelled' end as status,
    timestamptz '2026-01-01 00:00Z' + n * interval '2 minutes' as at,
    'customer' || 1 + floor(20000 * power((n * 7919 % 200000) / 200000.0, 3))::int || '@example.com' as email
) x
join customers c on lower(c.email) = x.email and c.deleted_at is null;

insert into order_lines (order_id, line_no, product_id, quantity, unit_price)
select o.id, l.no, p.id, 1 + (o.id + l.no) % 3, p.price
from orders o
cross join generate_series(1, 2) as l (no)
join products p on p.sku = 'SKU-' || lpad((1 + (o.id * 31 + l.no * 17) % 1000)::text, 5, '0');

analyze; -- without fresh statistics the plans say nothing
