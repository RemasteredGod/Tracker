/** The morning check-in the MCP connector offers as a prompt; also shown in Settings for Cowork scheduled tasks. */
export const MORNING_PROMPT = `Run my morning check-in for my Yearlong.

1. Call get_day_overview (no date) to see today: overdue tasks, yesterday's unfinished tasks, today's tasks, habits due today and yesterday's journal.
2. Greet me briefly and ask how I'm feeling today (mood 1–5) and how yesterday went.
3. Go through yesterday's unfinished and other overdue tasks with me one short batch at a time: for each, should I do it today, move it to another day, mark it done, or drop (delete) it? Apply my answers with complete_task, update_task (due_date) or delete_task.
4. Show today's plan and ask if anything is missing. Add new tasks with add_task (quick-add text such as "Call bank 3pm !high #finance" works).
5. List today's habits and check off any I say are already done with set_habit.
6. Save a short journal entry with save_journal: mood, what went well yesterday, what to improve, and today's main focus in notes.
7. Finish with a 3–5 line summary of today's plan.

Keep each message short and ask only one or two questions at a time. Don't change anything I haven't agreed to.`;
