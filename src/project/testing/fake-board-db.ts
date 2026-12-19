import { Prisma, TaskStatus } from '@prisma/client';

/**
 * A small in-memory stand-in for the board tables (Task, BoardColumn, Label,
 * TaskLabel), enough for the board and task-move services. `where` supports
 * plain values, null, `{ in }` and `{ not }`.
 */
export type TaskRow = {
  id: number;
  projectId: number;
  status: TaskStatus;
  order: number;
  columnId: number | null;
};
export type ColumnRow = {
  id: number;
  projectId: number;
  name: string;
  category: TaskStatus;
  order: number;
};
export type LabelRow = {
  id: number;
  projectId: number;
  name: string;
  color: string;
};
export type TaskLabelRow = { taskId: number; labelId: number };

type Where = Record<string, unknown>;

const matches = (row: Record<string, unknown>, where: Where = {}) =>
  Object.entries(where).every(([key, cond]) => {
    const value = row[key];
    if (cond === null) return value === null;
    if (typeof cond === 'object' && cond !== null) {
      const c = cond as { in?: unknown[]; not?: unknown };
      if (c.in && !c.in.includes(value)) return false;
      if ('not' in c && value === c.not) return false;
      return true;
    }
    return value === cond;
  });

const byOrderThenId = <T extends { order: number; id: number }>(a: T, b: T) =>
  a.order - b.order || a.id - b.id;

/** Minimal model: find/create/update/delete over an array of rows */
function table<T extends { id?: number }>(rows: T[], nextId: () => number) {
  const find = (where?: Where) =>
    rows.filter((r) => matches(r as Record<string, unknown>, where));
  return {
    rows,
    findMany: jest.fn(
      ({ where, orderBy }: { where?: Where; orderBy?: unknown } = {}) => {
        const found = find(where).map((r) => ({ ...r }));
        if (orderBy && 'order' in (found[0] ?? {})) {
          found.sort(byOrderThenId as never);
        }
        return Promise.resolve(found);
      },
    ),
    findFirst: jest.fn(({ where }: { where?: Where; orderBy?: unknown }) => {
      const found = find(where);
      if (found.length && 'order' in found[0])
        found.sort(byOrderThenId as never);
      return Promise.resolve(found[0] ? { ...found[0] } : null);
    }),
    findUniqueOrThrow: jest.fn(({ where }: { where: Where }) => {
      const found = find(where)[0];
      if (!found) throw new Error('not found');
      return Promise.resolve({ ...found });
    }),
    count: jest.fn(({ where }: { where?: Where } = {}) =>
      Promise.resolve(find(where).length),
    ),
    aggregate: jest.fn(({ where }: { where?: Where }) => {
      const orders = find(where).map(
        (r) => (r as unknown as { order: number }).order,
      );
      return Promise.resolve({
        _max: { order: orders.length ? Math.max(...orders) : null },
      });
    }),
    create: jest.fn(({ data }: { data: T }) => {
      if (
        'name' in data &&
        'color' in data &&
        rows.some(
          (r) =>
            (r as unknown as LabelRow).name ===
              (data as unknown as LabelRow).name &&
            (r as unknown as LabelRow).projectId ===
              (data as unknown as LabelRow).projectId,
        )
      ) {
        throw new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'test',
        });
      }
      const row = { id: nextId(), ...data } as T;
      rows.push(row);
      return Promise.resolve(row);
    }),
    createMany: jest.fn(({ data }: { data: T[] }) => {
      data.forEach((d) => rows.push({ id: nextId(), ...d } as T));
      return Promise.resolve({ count: data.length });
    }),
    update: jest.fn(({ where, data }: { where: Where; data: Partial<T> }) => {
      const row = find(where)[0];
      Object.entries(data).forEach(([k, v]) => {
        if (v !== undefined) (row as Record<string, unknown>)[k] = v;
      });
      return Promise.resolve(row);
    }),
    updateMany: jest.fn(
      ({ where, data }: { where: Where; data: Partial<T> }) => {
        const found = find(where);
        found.forEach((row) => Object.assign(row, data));
        return Promise.resolve({ count: found.length });
      },
    ),
    delete: jest.fn(({ where }: { where: Where }) => {
      const row = find(where)[0];
      rows.splice(rows.indexOf(row), 1);
      return Promise.resolve(row);
    }),
    deleteMany: jest.fn(({ where }: { where: Where }) => {
      const found = find(where);
      found.forEach((row) => rows.splice(rows.indexOf(row), 1));
      return Promise.resolve({ count: found.length });
    }),
  };
}

export function fakeBoardDb(seed: {
  tasks: TaskRow[];
  columns: ColumnRow[];
  labels?: LabelRow[];
  taskLabels?: TaskLabelRow[];
}) {
  let id = 1000;
  const nextId = () => ++id;
  const task = table(seed.tasks, nextId);
  const boardColumn = table(seed.columns, nextId);
  const label = table(seed.labels ?? [], nextId);
  const taskLabels = seed.taskLabels ?? [];
  const taskLabel = {
    rows: taskLabels,
    deleteMany: jest.fn(({ where }: { where: Where }) => {
      const keep = taskLabels.filter((r) => !matches(r, where));
      taskLabels.splice(0, taskLabels.length, ...keep);
      return Promise.resolve({});
    }),
    createMany: jest.fn(({ data }: { data: TaskLabelRow[] }) => {
      taskLabels.push(...data);
      return Promise.resolve({ count: data.length });
    }),
  };

  // Mirrors the cascades and SetNull of the real schema
  const deleteColumn = boardColumn.delete.getMockImplementation()!;
  boardColumn.delete.mockImplementation((args) => {
    task.rows
      .filter((t) => t.columnId === args.where.id)
      .forEach((t) => (t.columnId = null));
    return deleteColumn(args);
  });
  const deleteLabel = label.delete.getMockImplementation()!;
  label.delete.mockImplementation((args) => {
    const keep = taskLabels.filter((r) => r.labelId !== args.where.id);
    taskLabels.splice(0, taskLabels.length, ...keep);
    return deleteLabel(args);
  });

  const project = {
    findUniqueOrThrow: jest.fn(({ where }: { where: { id: number } }) =>
      Promise.resolve({
        id: where.id,
        title: 'Board',
        description: null,
        ownerId: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
        owner: { id: 1, name: 'Ali' },
        columns: boardColumn.rows
          .filter((c) => c.projectId === where.id)
          .sort(byOrderThenId),
        labels: label.rows
          .filter((l) => l.projectId === where.id)
          .sort((a, b) => a.name.localeCompare(b.name)),
        tasks: task.rows
          .filter((t) => t.projectId === where.id)
          .map((t) => ({
            ...t,
            title: `Task ${t.id}`,
            description: null,
            dueDate: new Date('2026-12-31'),
            priority: 'MEDIUM',
            assigneeId: null,
            assignee: null,
            labels: taskLabels
              .filter((r) => r.taskId === t.id)
              .map((r) => ({ labelId: r.labelId })),
          })),
      }),
    ),
  };

  return { task, boardColumn, label, taskLabel, project };
}

/** The ids of a column's tasks in board order */
export const columnTaskIds = (rows: TaskRow[], columnId: number) =>
  rows
    .filter((r) => r.columnId === columnId)
    .sort(byOrderThenId)
    .map((r) => r.id);

/** The three default columns for project 1: ids 11 (to do), 12, 13 (done) */
export const defaultColumns = (): ColumnRow[] => [
  { id: 11, projectId: 1, name: 'To do', category: 'TO_DO', order: 0 },
  {
    id: 12,
    projectId: 1,
    name: 'In progress',
    category: 'IN_PROGRESS',
    order: 1,
  },
  { id: 13, projectId: 1, name: 'Done', category: 'DONE', order: 2 },
];
