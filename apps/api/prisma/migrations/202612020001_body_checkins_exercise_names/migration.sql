ALTER TABLE "WorkoutSessionExercise" ADD COLUMN "plannedName" TEXT NOT NULL DEFAULT '';
CREATE TABLE "BodyCheckIn" (
  "id" UUID NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL,
  "date" TEXT NOT NULL,
  "weightKg" DECIMAL(7,3) NOT NULL,
  "appearance" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "BodyCheckIn_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "BodyCheckIn_userId_date_key" ON "BodyCheckIn"("userId", "date");
