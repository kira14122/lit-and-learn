// gradingData.ts
// Small pieces shared by the pages of the Grading section: reading long lists
// from the database, and knowing which saves are still running.

/** Reads every row. The database gives at most 1000 at a time. */
export async function allRows(page: (from: number, to: number) => any): Promise<any[]> {
  const out: any[] = [];
  for (let at = 0; ; at += 1000) {
    const { data, error } = await page(at, at + 999);
    if (error && at && error.code === 'PGRST103') return out;   // exactly 1000, 2000… rows: nothing after them
    if (error) throw error;
    out.push(...(data || []));
    if ((data || []).length < 1000) return out;
  }
}

// Shared by every opening of the pages: a save can still be running when you
// leave a page and come back, and the two must know about each other.
export const chain: Record<string, Promise<any>> = {};       // the saves of one student, one after another
export const tried: Record<string, string> = {};             // what was last sent for a new record

/** Waits for the saves that are running now (8 seconds at most), so a list is never older than they are. */
export const savesDone = (): Promise<any> =>
  Promise.race([Promise.all(Object.values(chain)), new Promise(done => setTimeout(done, 8000))]);