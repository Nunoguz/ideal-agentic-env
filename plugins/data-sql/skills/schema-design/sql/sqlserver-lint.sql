-- What a review of this schema should look at. Reads only the catalog of the current database. Columns: rule, object, detail.
SET NOCOUNT ON;
WITH tables AS (
  SELECT t.object_id, SCHEMA_NAME(t.schema_id) + '.' + t.name AS name FROM sys.tables t WHERE t.is_ms_shipped = 0
), cols AS (
  SELECT t.object_id, t.name, c.column_id, c.name AS col, TYPE_NAME(c.user_type_id) AS type, c.is_identity
  FROM tables t JOIN sys.columns c ON c.object_id = t.object_id
), idx AS (
  SELECT i.object_id, i.index_id, i.name, i.is_unique, i.has_filter, i.type,
    (SELECT STRING_AGG(CONCAT(k.column_id, IIF(k.is_descending_key = 1, 'd', 'a')), ',') WITHIN GROUP (ORDER BY k.key_ordinal) + ','
     FROM sys.index_columns k WHERE k.object_id = i.object_id AND k.index_id = i.index_id AND k.key_ordinal > 0) AS keys,
    (SELECT COUNT(*) FROM sys.index_columns k WHERE k.object_id = i.object_id AND k.index_id = i.index_id AND k.is_included_column = 1) AS included
  FROM sys.indexes i JOIN tables t ON t.object_id = i.object_id WHERE i.type IN (1, 2) AND i.is_disabled = 0
)
SELECT 'no-primary-key' AS rule_name, t.name AS object, 'rows cannot be named' AS detail
FROM tables t WHERE NOT EXISTS (SELECT 1 FROM sys.key_constraints k WHERE k.parent_object_id = t.object_id AND k.type = 'PK')
UNION ALL
SELECT 'foreign-key-without-index', t.name + '.' + f.name, 'a delete or key change in the parent reads the whole table'
FROM sys.foreign_keys f JOIN tables t ON t.object_id = f.parent_object_id
WHERE NOT EXISTS (
  SELECT 1 FROM idx WHERE idx.object_id = f.parent_object_id AND idx.has_filter = 0 AND NOT EXISTS (
    SELECT 1 FROM sys.foreign_key_columns fc
    WHERE fc.constraint_object_id = f.object_id AND NOT EXISTS (
      SELECT 1 FROM sys.index_columns k
      WHERE k.object_id = idx.object_id AND k.index_id = idx.index_id AND k.column_id = fc.parent_column_id
        AND k.key_ordinal BETWEEN 1 AND (SELECT COUNT(*) FROM sys.foreign_key_columns n WHERE n.constraint_object_id = f.object_id))))
UNION ALL
SELECT 'id-without-foreign-key', c.name + '.' + c.col, 'a reference nobody checks; an id of another system is fine'
FROM cols c
WHERE (c.col LIKE '%[_]id' OR c.col COLLATE Latin1_General_BIN2 LIKE '%[a-z]Id') AND c.col NOT IN ('public_id', 'PublicId')
  AND NOT EXISTS (SELECT 1 FROM sys.foreign_key_columns f WHERE f.parent_object_id = c.object_id AND f.parent_column_id = c.column_id)
UNION ALL
SELECT 'inexact-money', c.name + '.' + c.col, c.type + '; use decimal(p, s), or integer minor units'
FROM cols c
WHERE c.type IN ('float', 'real', 'money', 'smallmoney') AND EXISTS (
  SELECT 1 FROM (VALUES ('price'), ('amount'), ('total'), ('cost'), ('balance'), ('fee'), ('tax'), ('salary'), ('discount')) w (word) WHERE LOWER(c.col) LIKE '%' + w.word + '%')
UNION ALL
SELECT 'old-date-type', c.name + '.' + c.col, c.type + '; use datetime2 in UTC, or datetimeoffset' FROM cols c WHERE c.type IN ('datetime', 'smalldatetime')
UNION ALL
SELECT 'old-text-type', c.name + '.' + c.col, c.type + '; use nvarchar(max) or varbinary(max)' FROM cols c WHERE c.type IN ('text', 'ntext', 'image')
UNION ALL
SELECT 'small-primary-key', c.name + '.' + c.col, c.type + ' ends at two billion or less, failed inserts count too; use bigint'
FROM cols c WHERE c.is_identity = 1 AND c.type IN ('int', 'smallint', 'tinyint')
UNION ALL
SELECT 'redundant-index', t.name + '.' + a.name, 'covered by ' + b.name
FROM idx a JOIN idx b ON b.object_id = a.object_id AND b.index_id <> a.index_id JOIN tables t ON t.object_id = a.object_id
WHERE a.type = 2 AND a.is_unique = 0 AND a.has_filter = 0 AND b.has_filter = 0 AND a.included = 0
  AND LEFT(b.keys, LEN(a.keys)) = a.keys AND (LEN(b.keys) > LEN(a.keys) OR b.is_unique = 1 OR b.type = 1 OR a.index_id > b.index_id)
UNION ALL
SELECT 'not-validated', t.name + '.' + k.name, 'old rows may break it, and the optimizer ignores it; ALTER TABLE ... WITH CHECK CHECK CONSTRAINT'
FROM (SELECT parent_object_id, name FROM sys.foreign_keys WHERE is_not_trusted = 1 UNION ALL SELECT parent_object_id, name FROM sys.check_constraints WHERE is_not_trusted = 1) k
JOIN tables t ON t.object_id = k.parent_object_id
ORDER BY 1, 2;
