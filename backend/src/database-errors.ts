import { Prisma } from "@prisma/client";

export function sqlState(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return "";
  if (error.code === "P2034") return "40001";
  const adapter = error.meta?.driverAdapterError as
    { cause?: { originalCode?: string } } | undefined;
  return String(adapter?.cause?.originalCode ?? error.meta?.code ?? "");
}

// F01/F04/F07. Report a temporary failure without replaying an uncertain write.
export function databaseBusy(error: unknown) {
  return (
    sqlState(error) === "57014" ||
    (error instanceof Prisma.PrismaClientKnownRequestError &&
      ["P2024", "P1008", "P2028"].includes(error.code)) ||
    (error instanceof Error &&
      error.message.includes("timeout exceeded when trying to connect"))
  );
}
