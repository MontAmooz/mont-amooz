// PL-11/PL-12 (ADR-0019) — library writes shared by the course and session flows.
// Upsert per row instead of createMany({ skipDuplicates }): SQLite does not
// support skipDuplicates in Prisma, and the row counts here are small.
import type { Prisma } from "@prisma/client";

type LibraryClient = Pick<Prisma.TransactionClient, "libraryEntry">;

export interface LibraryRow {
  userId: string;
  pamphletId: string;
  source: string;
  sourceId?: string | null;
}

/** Add entries idempotently; an existing entry keeps its source and dates. */
export async function addLibraryEntries(client: LibraryClient, rows: LibraryRow[]): Promise<void> {
  for (const row of rows) {
    await client.libraryEntry.upsert({
      where: { userId_pamphletId: { userId: row.userId, pamphletId: row.pamphletId } },
      create: row,
      update: {},
    });
  }
}
