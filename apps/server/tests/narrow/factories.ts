import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

/**
 * Factories para entidades por test (change `ci-narrow-integration-gaps`,
 * tarea 1.3). Asumen que `globalSetup` ya ejecutó el seed de referencia
 * (roles, userStatus, eventTypes, productStatus).
 */

const uid = () => randomUUID();

// Reservado para tests que necesiten un usuario dedicado distinto del admin de seed.
// Ningún narrow test lo consume hoy; se mantiene para escalar el suite.
export async function createTestUser(
  prisma: PrismaClient,
  overrides: Record<string, unknown> = {}
) {
  const role = await prisma.roles.findUnique({ where: { code: 'C01' } });
  const status = await prisma.userStatus.findUnique({
    where: { code: 'C01' },
  });
  if (!role || !status) {
    throw new Error('Seed data missing: roles/userStatus not seeded');
  }
  const suffix = uid();
  return prisma.users.create({
    data: {
      name: `Test User ${suffix.slice(0, 8)}`,
      email: `test-${suffix}@example.com`,
      password: 'not-used-in-tests',
      birthday: new Date('1990-01-01T00:00:00.000Z'),
      lastUpdatedBy: 1,
      roleId: role.id,
      socialSecurity: `SS-${suffix.slice(0, 12)}`,
      startDate: new Date('2024-01-01T00:00:00.000Z'),
      state: 'Active',
      statusId: status.id,
      telephone: '3000000000',
      zipcode: '00000',
      ...overrides,
    } as never,
  });
}

export async function createTestWarehouse(
  prisma: PrismaClient,
  overrides: Record<string, unknown> = {}
) {
  return prisma.warehouse.create({
    data: {
      name: `Test Warehouse ${uid().slice(0, 8)}`,
      description: 'narrow test',
      address: 'Test Street 1',
      createdOn: new Date(),
      ...overrides,
    } as never,
  });
}

export async function createTestProduct(
  prisma: PrismaClient,
  overrides: Record<string, unknown> = {}
) {
  const status = await prisma.productStatus.findUnique({
    where: { code: 'C01' },
  });
  if (!status) throw new Error('Seed data missing: productStatus not seeded');

  let category = await prisma.productCategories.findFirst();
  if (!category) {
    category = await prisma.productCategories.create({
      data: {
        code: `C${uid().slice(0, 2)}`,
        description: `Category ${uid().slice(0, 8)}`,
        createdOn: new Date(),
      },
    });
  }

  const suffix = uid();
  return prisma.products.create({
    data: {
      sku: `SKU-${suffix.slice(0, 8)}`,
      name: `Test Product ${suffix.slice(0, 8)}`,
      productCategoryId: category.id,
      productStatusId: status.id,
      price: 10,
      cost: 5,
      createdBy: 1,
      createdOn: new Date(),
      ...overrides,
    } as never,
  });
}

export async function createTestStock(
  prisma: PrismaClient,
  overrides: Record<string, unknown> = {}
) {
  const {
    productId,
    warehouseId,
    createdBy = 1,
    quantity = 0,
    minimum = 0,
    unitMeasure = 'PIECES',
    ...rest
  } = overrides;

  const resolvedProductId = productId ?? (await createTestProduct(prisma)).id;
  const resolvedWarehouseId =
    warehouseId ?? (await createTestWarehouse(prisma)).id;

  return prisma.stock.create({
    data: {
      quantity: quantity as number,
      minimum: minimum as number,
      unitMeasure: unitMeasure as never,
      productId: resolvedProductId as number,
      warehouseId: resolvedWarehouseId as number,
      createdBy: createdBy as number,
      createdOn: new Date(),
      ...rest,
    } as never,
  });
}

export async function createTestEvent(
  prisma: PrismaClient,
  overrides: Record<string, unknown> = {}
) {
  const eventType = await prisma.eventTypes.findUnique({
    where: { code: 'C01' },
  });
  if (!eventType) throw new Error('Seed data missing: eventTypes not seeded');

  const suffix = uid();
  return prisma.events.create({
    data: {
      title: `Test Event ${suffix.slice(0, 8)}`,
      description: 'narrow test event',
      startTime: new Date('1970-01-01T09:00:00.000Z'),
      endTime: new Date('1970-01-01T10:00:00.000Z'),
      eventDate: new Date('2026-01-01T00:00:00.000Z'),
      modality: 'IN_PERSON',
      location: 'Test Location',
      createdBy: 1,
      createdOn: new Date(),
      eventTypeId: eventType.id,
      ...overrides,
    } as never,
  });
}

export async function createTestProvider(
  prisma: PrismaClient,
  overrides: Record<string, unknown> = {}
) {
  const suffix = uid();
  return prisma.productProviders.create({
    data: {
      code: `P${suffix.slice(0, 2)}`,
      name: `Provider ${suffix.slice(0, 8)}`,
      createdOn: new Date(),
      createdBy: 1,
      ...overrides,
    } as never,
  });
}

export async function createTestEmployee(
  prisma: PrismaClient,
  overrides: Record<string, unknown> = {}
) {
  const suffix = uid();
  let position = await prisma.positions.findFirst();
  if (!position) {
    position = await prisma.positions.create({
      data: {
        code: `POS${suffix.slice(0, 4)}`,
        name: 'Test Position',
        createdOn: new Date(),
      },
    });
  }
  let department = await prisma.departments.findFirst();
  if (!department) {
    department = await prisma.departments.create({
      data: {
        code: `DEP${suffix.slice(0, 4)}`,
        name: 'Test Department',
        createdOn: new Date(),
      },
    });
  }
  return prisma.employees.create({
    data: {
      name: 'Test',
      lastName: 'Employee',
      dni_hash: `hash-${suffix}`,
      dni: `DNI-${suffix.slice(0, 10)}`,
      email: `employee-${suffix}@example.com`,
      startDate: new Date('2024-01-01T00:00:00.000Z'),
      positionId: position.id,
      departmentId: department.id,
      salary: '1000',
      createdBy: 1,
      createdOn: new Date(),
      ...overrides,
    } as never,
  });
}

export async function createTestVacation(
  prisma: PrismaClient,
  overrides: Record<string, unknown> = {}
) {
  const {
    employeeId,
    status = 'PENDING',
    startDate = new Date('2026-03-02T00:00:00.000Z'),
    endDate = new Date('2026-03-04T00:00:00.000Z'),
    ...rest
  } = overrides;

  const resolvedEmployeeId =
    (employeeId as number | undefined) ?? (await createTestEmployee(prisma)).id;

  return prisma.vacation.create({
    data: {
      employeeId: resolvedEmployeeId,
      status: status as never,
      startDate: startDate as Date,
      endDate: endDate as Date,
      createdBy: 1,
      createdOn: new Date(),
      ...rest,
    } as never,
  });
}
