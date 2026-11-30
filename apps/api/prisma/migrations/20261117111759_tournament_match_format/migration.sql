-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "decidingSetFormat" TEXT NOT NULL DEFAULT 'set',
ADD COLUMN     "setsToWin" INTEGER NOT NULL DEFAULT 2;

-- AlterTable
ALTER TABLE "TournamentMatch" ADD COLUMN     "outcome" TEXT,
ADD COLUMN     "sets" JSONB;
