-- CreateTable
CREATE TABLE "ingest_installations" (
    "id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "ingest_installations_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "camera_sessions" ADD COLUMN "installation_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "ingest_installations_token_hash_key" ON "ingest_installations"("token_hash");

-- CreateIndex
CREATE INDEX "camera_sessions_installation_id_idx" ON "camera_sessions"("installation_id");

-- AddForeignKey
ALTER TABLE "camera_sessions" ADD CONSTRAINT "camera_sessions_installation_id_fkey" FOREIGN KEY ("installation_id") REFERENCES "ingest_installations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
