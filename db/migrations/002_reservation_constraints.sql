CREATE UNIQUE INDEX reservations_confirmed_event_user_idx
  ON reservations (event_id, user_id)
  WHERE status = 'confirmed';
