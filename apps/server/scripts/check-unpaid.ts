import { prisma } from '../src/config/db.js';

const main = async () => {
  const rows = await prisma.vacation.findMany({
    where: { status: 'APPROVED', paid: false },
    select: { id: true, employeeId: true, startDate: true, endDate: true },
  });
  console.log(JSON.stringify(rows, null, 2));
  await prisma.$disconnect();
};

main();
