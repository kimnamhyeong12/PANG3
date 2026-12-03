// Show the state saved with this report, even if the visit has since restarted.
export function reportWorkStatus(report) {
  const value = String(report?.progressStatus || report?.taskStatus || report?.status || '').trim().toLowerCase();
  if (['complete', 'completed', 'done'].includes(value)) return 'complete';
  if (['working', 'in_progress', 'progress'].includes(value)) return 'working';
  return 'pending';
}
