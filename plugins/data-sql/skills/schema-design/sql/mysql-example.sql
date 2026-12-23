-- A small shop: the patterns of patterns.md in MySQL 8.4 and 9.7. This plugin's CI creates it and proves that each rule refuses bad rows.
create table customers (
  id bigint not null auto_increment primary key,
  email varchar(254) not null check (email like '%_@_%'),
  name varchar(200) not null check (char_length(name) >= 1),
  created_at datetime(6) not null default (utc_timestamp(6)),
  deleted_at datetime(6),
  index customers_email (email), -- for the sign-in; the unique key below is on an expression
  -- One active account per address. MySQL has no partial index, but null is never a duplicate. The default collation ignores case.
  unique key customers_email_active ((if(deleted_at is null, email, null)))
);

create table products (
  id bigint not null auto_increment primary key,
  sku varchar(40) not null unique,
  name varchar(200) not null,
  price decimal(12, 2) not null check (price >= 0),
  currency char(3) not null check (regexp_like(currency, '^[A-Z]{3}$', 'c')),
  attributes json not null default (json_object()) check (json_type(attributes) = 'OBJECT')
);

create table orders (
  id bigint not null auto_increment primary key,
  public_id binary(16) not null unique default (uuid_to_bin(uuid())), -- uuid() can be guessed from its neighbours: let the service create a random one
  customer_id bigint not null,
  status varchar(20) not null default 'open' check (status in ('open', 'paid', 'shipped', 'cancelled')),
  placed_at datetime(6) not null default (utc_timestamp(6)),
  cancelled_at datetime(6),
  constraint orders_cancelled check ((status = 'cancelled') = (cancelled_at is not null)),
  constraint orders_customer foreign key (customer_id) references customers (id),
  index orders_customer_placed (customer_id, placed_at desc, id desc) -- "my orders", newest first
);

create table order_lines (
  order_id bigint not null,
  line_no int not null check (line_no > 0),
  product_id bigint not null,
  quantity int not null check (quantity > 0),
  unit_price decimal(12, 2) not null check (unit_price >= 0), -- the price of that day
  primary key (order_id, line_no),
  constraint order_lines_order foreign key (order_id) references orders (id) on delete cascade,
  constraint order_lines_product foreign key (product_id) references products (id)
);

create table order_status_changes (
  id bigint not null auto_increment primary key,
  order_id bigint not null,
  status varchar(20) not null,
  changed_at datetime(6) not null default (utc_timestamp(6)),
  constraint order_status_changes_order foreign key (order_id) references orders (id) on delete cascade,
  index order_status_changes_order_time (order_id, changed_at)
);
