-- Up Migration

-- Заявка. У каждого посетителя демо своя копия, поэтому номер не уникален.
create table orders (
  id                uuid primary key default gen_random_uuid(),
  access_token_hash bytea not null unique,
  number            text not null,
  state             text not null
    check (state in ('received', 'matching', 'decision', 'agreed', 'paid', 'shipped')),
  payer_name        text not null,
  payer_inn         text not null,
  payer_kpp         text not null,
  payer_address     text not null,
  payer_email       text not null,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null
);

create index orders_expires_at_idx on orders (expires_at);

-- Что запросил покупатель.
create table order_items (
  order_id    uuid not null references orders on delete cascade,
  position    integer not null check (position > 0),
  client_name text not null,
  quantity    integer not null check (quantity > 0),
  unit        text not null,
  primary key (order_id, position)
);

-- Что предложил поставщик. Нет предложения — нет строки, поэтому «цена 0» или «цена null»
-- в базе невозможны. Сумма строки не хранится: это всегда цена × количество.
create table offers (
  order_id           uuid not null,
  position           integer not null,
  supplier_name      text not null,
  supplier_sku       text not null,
  unit_price_kopecks bigint not null check (unit_price_kopecks > 0),
  shipping_eta       text,
  primary key (order_id, position),
  foreign key (order_id, position) references order_items on delete cascade
);

-- Сумма хранится отдельно: она напечатана в документе и не должна меняться вместе с предложениями.
create table invoices (
  order_id      uuid primary key references orders on delete cascade,
  number        text not null,
  filename      text not null,
  total_kopecks bigint not null check (total_kopecks > 0)
);

-- Журнал: кто, когда, из какого состояния в какое. Первая запись — создание, from_state пуст.
create table order_events (
  id         bigint generated always as identity primary key,
  order_id   uuid not null references orders on delete cascade,
  actor      text not null check (actor in ('system', 'buyer', 'demo')),
  from_state text,
  to_state   text not null,
  created_at timestamptz not null default now()
);

create index order_events_order_id_idx on order_events (order_id, id);

-- Down Migration

drop table order_events, invoices, offers, order_items, orders;
