import type { Pool } from "pg";

// Pick tomorrow in Nepal so policy decisions and deferrals are inside the
// fixture's seven-day grant and still ahead of the real queue coordinator.
export async function nextNotificationDay(db: Pool) {
  const { rows: [row] } = await db.query<{ midnight: Date }>(
    `SELECT (date_trunc('day', clock_timestamp() AT TIME ZONE 'Asia/Kathmandu') + interval '1 day')
         AT TIME ZONE 'Asia/Kathmandu' AS midnight`,
  );
  return (hour: number, minute = 0, daysLater = 0) => new Date(row!.midnight.getTime() + ((daysLater * 24 + hour) * 60 + minute) * 60_000);
}
