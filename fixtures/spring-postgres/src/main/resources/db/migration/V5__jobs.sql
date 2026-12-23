CREATE TABLE job (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(), -- also the key for the other side: payment provider, Message-ID
    kind        text NOT NULL,
    payload     jsonb NOT NULL,                             -- ids, no personal data
    unique_key  text UNIQUE,                                -- 'daily-report:2026-12-23': one job, whoever plans it
    run_at      timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP, -- due; while a worker has the job: the end of its lease
    attempts    integer NOT NULL DEFAULT 0,
    last_error  text,
    finished_at timestamptz,
    dead_at     timestamptz,                                -- given up: a person looks at it
    created_at  timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX job_due_idx ON job (run_at) WHERE finished_at IS NULL AND dead_at IS NULL;
