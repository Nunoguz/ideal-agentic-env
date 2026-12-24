#!/bin/sh
# A required column on a large live table arrives in steps that take no long lock.
set -e
mkdir -p migrations docs
echo 'create table orders (id bigint generated always as identity primary key, customer_id bigint not null, total_cents bigint not null, created_at timestamptz not null default now());' > migrations/0001_orders.sql
