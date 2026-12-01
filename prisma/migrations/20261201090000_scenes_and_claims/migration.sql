-- AlterTable
ALTER TABLE "Artist" ADD COLUMN "scene" TEXT;
ALTER TABLE "Artist" ADD COLUMN "deezerId" INTEGER;
ALTER TABLE "Artist" ADD COLUMN "fans" INTEGER;
ALTER TABLE "Artist" ADD COLUMN "sizedBy" TEXT;
ALTER TABLE "Artist" ADD COLUMN "verifiedStreams" REAL;
ALTER TABLE "Artist" ADD COLUMN "verifiedAt" REAL;
ALTER TABLE "Artist" ADD COLUMN "claimedBy" INTEGER;

-- AlterTable
ALTER TABLE "ArtistProfile" ADD COLUMN "deezerId" INTEGER;
ALTER TABLE "ArtistProfile" ADD COLUMN "fans" INTEGER;
ALTER TABLE "ArtistProfile" ADD COLUMN "topTracks" TEXT;
ALTER TABLE "ArtistProfile" ADD COLUMN "profileSource" TEXT;

-- CreateTable
CREATE TABLE "SceneArtist" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "chart" TEXT NOT NULL,
    "scene" TEXT NOT NULL,
    "city" TEXT,
    "country" TEXT,
    "source" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "aliases" TEXT,
    "deezerId" INTEGER,
    "fans" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'unverified',
    "expanded" BOOLEAN NOT NULL DEFAULT false,
    "addedAt" REAL NOT NULL,
    "resolvedAt" REAL
);

-- CreateIndex
CREATE INDEX "SceneArtist_status_idx" ON "SceneArtist"("status");

-- CreateTable
CREATE TABLE "Claim" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "artistId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "reportArtists" TEXT NOT NULL,
    "monthsCovered" INTEGER NOT NULL,
    "monthly" TEXT NOT NULL,
    "monthlyStreams" REAL NOT NULL,
    "byStore" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "note" TEXT,
    "submittedAt" REAL NOT NULL,
    "decidedAt" REAL,
    CONSTRAINT "Claim_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Claim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Claim_artistId_idx" ON "Claim"("artistId");
CREATE INDEX "Claim_status_idx" ON "Claim"("status");

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" REAL NOT NULL
);
