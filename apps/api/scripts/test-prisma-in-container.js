const { PrismaClient } = require('/app/node_modules/@prisma/client');
const p = new PrismaClient();
p.$queryRaw`SELECT 1 as ok`.then((r) => {
  console.log('OK', r);
  return p.$disconnect();
}).catch((e) => {
  console.error('ERR', e.message);
  process.exit(1);
});
