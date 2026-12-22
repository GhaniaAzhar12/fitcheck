-- AlterEnum
ALTER TYPE "CreditReason" ADD VALUE 'PAYMENT_REVERSED';

-- AlterTable
ALTER TABLE "credit_entry" ADD COLUMN     "paddleAdjustmentId" TEXT,
ADD COLUMN     "paddleTransactionId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "credit_entry_paddleTransactionId_key" ON "credit_entry"("paddleTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "credit_entry_paddleAdjustmentId_key" ON "credit_entry"("paddleAdjustmentId");
