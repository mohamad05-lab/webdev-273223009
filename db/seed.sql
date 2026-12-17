\getenv seed_password SEED_STUDENT_PASSWORD

BEGIN;

INSERT INTO users (id, email, password_hash, role)
VALUES
  (
    '00000000-0000-4000-8000-000000000001',
    'student.one@example.test',
    crypt(:'seed_password', gen_salt('bf', 12)),
    'student'
  ),
  (
    '00000000-0000-4000-8000-000000000002',
    'student.two@example.test',
    crypt(:'seed_password', gen_salt('bf', 12)),
    'student'
  )
ON CONFLICT (id) DO UPDATE
SET email = EXCLUDED.email,
    password_hash = EXCLUDED.password_hash,
    role = EXCLUDED.role;

INSERT INTO events (id, title, starts_at, capacity)
VALUES
  (
    '00000000-0000-4000-8000-000000000101',
    'Campus Gardening Meetup',
    date_trunc('day', now()) + interval '1 day 18 hours',
    24
  ),
  (
    '00000000-0000-4000-8000-000000000102',
    'Board Games Social',
    date_trunc('day', now()) + interval '5 days 17 hours',
    32
  ),
  (
    '00000000-0000-4000-8000-000000000103',
    'Open Mic Night',
    date_trunc('day', now()) + interval '10 days 19 hours',
    40
  )
ON CONFLICT (id) DO UPDATE
SET title = EXCLUDED.title,
    starts_at = EXCLUDED.starts_at,
    capacity = EXCLUDED.capacity;

INSERT INTO reservations (id, event_id, user_id, status)
VALUES
  (
    '00000000-0000-4000-8000-000000000201',
    '00000000-0000-4000-8000-000000000101',
    '00000000-0000-4000-8000-000000000002',
    'confirmed'
  ),
  (
    '00000000-0000-4000-8000-000000000202',
    '00000000-0000-4000-8000-000000000103',
    '00000000-0000-4000-8000-000000000001',
    'confirmed'
  )
ON CONFLICT (id) DO UPDATE
SET event_id = EXCLUDED.event_id,
    user_id = EXCLUDED.user_id,
    status = EXCLUDED.status;

COMMIT;