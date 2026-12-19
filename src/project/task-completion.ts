import { Prisma, TaskStatus } from '@prisma/client';

/**
 * Keeps Task.completedAt in step with the Done column: it is stamped when a
 * task first lands in Done and cleared when it leaves. The profile activity
 * heatmap counts tasks by this date. Call it after any change to task status.
 */
export async function syncTaskCompletion(
  tx: Prisma.TransactionClient,
  projectId: number,
): Promise<void> {
  await tx.task.updateMany({
    where: { projectId, status: TaskStatus.DONE, completedAt: null },
    data: { completedAt: new Date() },
  });
  await tx.task.updateMany({
    where: {
      projectId,
      status: { not: TaskStatus.DONE },
      completedAt: { not: null },
    },
    data: { completedAt: null },
  });
}
