-- Optional sample data so the dashboard has something to show.
-- Dates are relative to today (Asia/Kolkata), so it works whenever you run it.
-- Run AFTER schema.sql. To start clean later, delete these rows from the Table Editor.

do $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  wk    date := date_trunc('week', (now() at time zone 'Asia/Kolkata'))::date; -- Monday
  g_ship uuid; g_read uuid; g_save uuid; g_gym uuid;
  h_read uuid; h_med uuid; h_deep uuid; h_sugar uuid; h_gym uuid;
  t_mw uuid;
  d date;
begin
  -- Goals
  insert into goals (title, category, type, target_date) values ('Ship tracker v1', 'career', 'milestone', today + 58) returning id into g_ship;
  insert into goals (title, category, type, target_value, current_value, unit, target_date)
    values ('Read 24 books', 'learning', 'numeric', 24, 19, 'books', make_date(extract(year from today)::int, 12, 31)) returning id into g_read;
  insert into goals (title, category, type, target_value, current_value, unit, target_date)
    values ('Save ₹1,00,000', 'finance', 'numeric', 100000, 62000, '₹', today + 117) returning id into g_save;
  insert into goals (title, category, type, timeframe, target_date)
    values ('Gym 4× a week this month', 'health', 'tasks', 'monthly', (date_trunc('month', today) + interval '1 month - 1 day')::date) returning id into g_gym;

  insert into goal_milestones (goal_id, title, done, sort_order) values
    (g_ship, 'Feature plan', true, 1), (g_ship, 'Design all screens', true, 2), (g_ship, 'Login + dashboard', true, 3),
    (g_ship, 'Tasks & habits pages', false, 4), (g_ship, 'Google Calendar', false, 5), (g_ship, 'Deploy to Vercel', false, 6);
  update goal_milestones set done_at = now() - make_interval(days => (4 - sort_order) * 9) where goal_id = g_ship and done;
  update goals set created_at = now() - interval '33 days' where id = g_ship;

  -- Tasks
  insert into tasks (title, due_date, priority, tags) values ('Fill weekly timesheet', today - 2, 'high', '{work}');
  insert into tasks (title, due_date, priority, tags) values ('Renew gym membership', today - 1, 'low', '{health}');
  insert into tasks (title, due_date, due_time, priority, tags, goal_id)
    values ('Write middleware for /api routes', today, '11:00', 'high', '{tracker}', g_ship) returning id into t_mw;
  insert into tasks (title, parent_id, status, completed_at) values
    ('Verify cookie', t_mw, 'done', now()), ('Redirect to login', t_mw, 'done', now()),
    ('Protect server actions', t_mw, 'todo', null), ('Write tests', t_mw, 'todo', null);
  insert into tasks (title, due_date, due_time, priority, tags) values ('Review PR: session cookie signing', today, '15:00', 'med', '{tracker}');
  insert into tasks (title, due_date, due_time, priority, tags, recurrence) values ('DSA practice — 3 problems', today, '18:00', 'med', '{study}', 'daily');
  insert into tasks (title, due_date, due_time, priority, tags, recurrence, goal_id) values ('Gym — push day', today, '19:00', 'low', '{health}', 'weekly', g_gym);
  insert into tasks (title, due_date, due_time, priority, tags, goal_id) values ('Quick-add parser: dates and tags', today + 1, '10:00', 'med', '{tracker}', g_ship);
  insert into tasks (title, due_date, priority, tags) values ('Read: DDIA ch. 5', today + 1, 'low', '{study}');

  -- Completed tasks this week (for the "This week" chart)
  d := wk;
  while d < today loop
    insert into tasks (title, due_date, status, completed_at, tags)
      select 'Done task ' || g, d, 'done', (d + time '14:00') at time zone 'Asia/Kolkata', '{work}'
      from generate_series(1, 3 + (extract(day from d)::int % 3)) g;
    d := d + 1;
  end loop;
  insert into tasks (title, due_date, status, completed_at, goal_id) values
    ('Gym — legs', today - 3, 'done', now() - interval '3 days', g_gym),
    ('Gym — pull', today - 5, 'done', now() - interval '5 days', g_gym);

  -- Habits
  insert into habits (name, short_name, sort_order) values ('Read 30 min', 'Read', 1) returning id into h_read;
  insert into habits (name, short_name, sort_order) values ('Meditate', 'Meditate', 2) returning id into h_med;
  insert into habits (name, short_name, days, sort_order) values ('Deep work 2h', 'Deep work', '{0,1,2,3,4}', 3) returning id into h_deep;
  insert into habits (name, short_name, sort_order) values ('No sugar', 'No sugar', 4) returning id into h_sugar;
  insert into habits (name, short_name, target_per_week, sort_order) values ('Gym', 'Gym', 4, 5) returning id into h_gym;

  insert into habit_logs (habit_id, date) select h_read, today - g from generate_series(0, 11) g;
  insert into habit_logs (habit_id, date) select h_med, today - g from generate_series(0, 2) g;
  insert into habit_logs (habit_id, date) select h_deep, today - g from generate_series(1, 13) g
    where extract(isodow from today - g) < 6;
  insert into habit_logs (habit_id, date) select h_sugar, today - g from generate_series(1, 4) g;
  insert into habit_logs (habit_id, date) select h_gym, today - g from generate_series(1, 40) g where g % 2 = 0;
end $$;
