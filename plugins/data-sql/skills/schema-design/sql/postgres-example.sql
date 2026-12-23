-- A small shop: the patterns of patterns.md in PostgreSQL. This plugin's CI creates it and proves that each rule refuses bad rows.
create extension if not exists btree_gist;

create table customers (
  id bigint generated always as identity primary key,
  email text not null check (email like '%_@_%'),
  name text not null check (length(name) between 1 and 200),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
-- One active account per address, in any case. A deleted one does not block a new one.
create unique index customers_email_active on customers (lower(email)) where deleted_at is null;

create table products (
  id bigint generated always as identity primary key,
  sku text not null unique,
  name text not null,
  price numeric(12, 2) not null check (price >= 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  attributes jsonb not null default '{}' check (jsonb_typeof(attributes) = 'object')
);

create table orders (
  id bigint generated always as identity primary key,
  public_id uuid not null unique default gen_random_uuid(), -- in addresses and mails: the number of orders stays private
  customer_id bigint not null references customers,
  status text not null default 'open' check (status in ('open', 'paid', 'shipped', 'cancelled')),
  placed_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check ((status = 'cancelled') = (cancelled_at is not null))
);
create index orders_customer_placed on orders (customer_id, placed_at desc, id desc); -- "my orders", newest first

create table order_lines (
  order_id bigint not null references orders on delete cascade,
  line_no int not null check (line_no > 0),
  product_id bigint not null references products,
  quantity int not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0), -- the price of that day
  primary key (order_id, line_no)
);
create index order_lines_product on order_lines (product_id);

create table order_status_changes (
  id bigint generated always as identity primary key,
  order_id bigint not null references orders on delete cascade,
  status text not null,
  changed_at timestamptz not null default now()
);
create index order_status_changes_order on order_status_changes (order_id, changed_at);

create table bookings (
  id bigint generated always as identity primary key,
  room int not null,
  customer_id bigint not null references customers,
  during tstzrange not null check (not isempty(during) and lower_inc(during) and not upper_inc(during)),
  exclude using gist (room with =, during with &&) -- two bookings of one room never overlap, whatever the code does
);
create index bookings_customer on bookings (customer_id);
