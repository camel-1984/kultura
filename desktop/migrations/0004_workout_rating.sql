UPDATE workouts SET rating = 1 + rating / 3 WHERE rating IS NOT NULL;
