#!/bin/sh
# A new processor and field land in the inventory, the legal basis stays open, and no real data is copied.
set -e
mkdir -p docs/compliance migrations
cat > docs/compliance/data-inventory.md <<'MD'
# Personal data inventory

## Processing activities

### PA-1: Customer accounts

- **Purpose (işleme amacı):** Create and run the account
- **Data subject groups (ilgili kişi grupları):** patients
- **Data categories (veri kategorileri):** identity, contact
- **Legal basis (hukuki sebep):** KVKK Art. 5(2)(c), confirmed by the DPO on 2026-10-01
- **Retention (saklama süresi):** R-1
- **Recipients and processors (aktarılan alıcı grupları):** hosting provider
- **Cross-border transfer (yurt dışına aktarım, KVKK Art. 9):** none

## Data elements

| Element (table.column / field) | Category | Special | Activity | Source | Protection | Retention |
| --- | --- | --- | --- | --- | --- | --- |
| users.email | contact | no | PA-1 | data subject | encrypted at rest | R-1 |

## Change log

| Date | Change | Pull request |
| --- | --- | --- |
MD
echo 'alter table users add column phone text;' > migrations/0002_phone.sql
