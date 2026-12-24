-- Many rows for the example schema, for query plans and load tests. The same rows every time: nothing is random, and the clock is fixed.
set session cte_max_recursion_depth = 200000;

insert into customers (email, name, created_at)
with recursive n (n) as (select 1 union all select n + 1 from n where n < 20000)
select concat('customer', n, '@example.com'), concat('Customer ', n), '2026-01-01' + interval n minute from n;

insert into products (sku, name, price, currency)
with recursive n (n) as (select 1 union all select n + 1 from n where n < 1000)
select concat('SKU-', lpad(n, 5, '0')), concat('Product ', n), (n % 500) + 0.99, 'EUR' from n;

-- Real data is uneven: a few customers have most of the orders. An even distribution hides bad plans.
-- 200000e0, not 200000: a division of whole numbers is a decimal with four places, and 0.99999 becomes 1.
insert into orders (public_id, customer_id, status, placed_at, cancelled_at)
with recursive n (n) as (select 1 union all select n + 1 from n where n < 200000),
x as (
  select n, case when n % 100 < 90 then 'shipped' when n % 100 < 96 then 'paid' when n % 100 < 98 then 'open' else 'cancelled' end as status,
    '2026-01-01' + interval 2 * n minute as at,
    concat('customer', 1 + floor(20000 * pow((n * 7919 % 200000) / 200000e0, 3)), '@example.com') as email
  from n
)
select left(unhex(sha2(x.n, 256)), 16), c.id, x.status, x.at, if(x.status = 'cancelled', x.at + interval 1 hour, null)
from x join customers c on c.email = x.email and c.deleted_at is null;

insert into order_lines (order_id, line_no, product_id, quantity, unit_price)
select o.id, l.no, p.id, 1 + (o.id + l.no) % 3, p.price
from orders o
cross join (select 1 as no union all select 2) l
join products p on p.sku = concat('SKU-', lpad(1 + (o.id * 31 + l.no * 17) % 1000, 5, '0'));

analyze table customers, products, orders, order_lines; -- without fresh statistics the plans say nothing
