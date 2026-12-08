import { isEmptyDay, rowFromDay, totalsFromRow } from './rows';
import type { PullRemote, PushDays, RemoteDay } from './types';

export const pushDays: PushDays = async (client, deviceId, days) => {
  const rows = days.filter((d) => !isEmptyDay(d)).map((d) => rowFromDay(d, deviceId));
  if (rows.length === 0) return 0;
  await client.upsertRows(rows);
  return rows.length;
};

export const pullRemote: PullRemote = async (client, deviceId, sinceDay) => {
  const rows = await client.selectRows(sinceDay);
  const grouped: Record<string, RemoteDay> = {};
  for (const row of rows) {
    if (row.device_id === deviceId) continue;
    const byDevice = grouped[row.day] ?? (grouped[row.day] = {});
    byDevice[row.device_id] = totalsFromRow(row);
  }
  return grouped;
};
