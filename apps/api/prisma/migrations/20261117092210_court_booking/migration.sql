-- AlterTable
ALTER TABLE "Club" ADD COLUMN     "courtHourlyRate" INTEGER,
ADD COLUMN     "courtHours" JSONB,
ADD COLUMN     "isFederal" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Court" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "surface" TEXT,
    "covered" BOOLEAN NOT NULL DEFAULT false,
    "lights" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Court_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourtBooking" (
    "id" TEXT NOT NULL,
    "courtId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'confirmed',
    "amount" INTEGER NOT NULL,
    "paidWith" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelledBy" TEXT,
    "verificationCode" TEXT NOT NULL,
    "checkedInAt" TIMESTAMP(3),
    "checkedInById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourtBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourtCredit" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceBookingId" TEXT NOT NULL,
    "usedByBookingId" TEXT,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourtCredit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourtBookingSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "maxAdvanceDays" INTEGER NOT NULL DEFAULT 14,
    "maxUpcomingPerUser" INTEGER NOT NULL DEFAULT 3,
    "creditCancelHours" INTEGER NOT NULL DEFAULT 2,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourtBookingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Court_clubId_active_idx" ON "Court"("clubId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "CourtBooking_verificationCode_key" ON "CourtBooking"("verificationCode");

-- CreateIndex
CREATE INDEX "CourtBooking_userId_startsAt_idx" ON "CourtBooking"("userId", "startsAt");

-- CreateIndex
CREATE INDEX "CourtBooking_courtId_startsAt_idx" ON "CourtBooking"("courtId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "CourtCredit_sourceBookingId_key" ON "CourtCredit"("sourceBookingId");

-- CreateIndex
CREATE UNIQUE INDEX "CourtCredit_usedByBookingId_key" ON "CourtCredit"("usedByBookingId");

-- CreateIndex
CREATE INDEX "CourtCredit_userId_usedByBookingId_idx" ON "CourtCredit"("userId", "usedByBookingId");

-- AddForeignKey
ALTER TABLE "Court" ADD CONSTRAINT "Court_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtBooking" ADD CONSTRAINT "CourtBooking_courtId_fkey" FOREIGN KEY ("courtId") REFERENCES "Court"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtBooking" ADD CONSTRAINT "CourtBooking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtCredit" ADD CONSTRAINT "CourtCredit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtCredit" ADD CONSTRAINT "CourtCredit_sourceBookingId_fkey" FOREIGN KEY ("sourceBookingId") REFERENCES "CourtBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourtCredit" ADD CONSTRAINT "CourtCredit_usedByBookingId_fkey" FOREIGN KEY ("usedByBookingId") REFERENCES "CourtBooking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Anti double réservation : un seul créneau CONFIRMÉ par terrain et par heure.
-- Index partiel (les réservations annulées libèrent le créneau).
CREATE UNIQUE INDEX "CourtBooking_court_slot_confirmed_key"
  ON "CourtBooking" ("courtId", "startsAt")
  WHERE "status" = 'confirmed';

-- Ligne unique de réglages (valeurs par défaut décidées le 17/11/2026).
INSERT INTO "CourtBookingSettings" ("id", "maxAdvanceDays", "maxUpcomingPerUser", "creditCancelHours", "updatedAt")
VALUES (1, 14, 3, 2, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
