import { PrismaClient } from '@prisma/client';

// Build URL explicitly and pass via datasources option to bypass any
// .env / process.env parsing quirks the CLI has on Windows.
const url = 'postgresql://yadron:yadron_dev_pwd@127.0.0.1:5432/yadron?schema=public';
console.log('Using URL:', url);

const prisma = new PrismaClient({
  datasources: { db: { url } },
  log: ['query', 'info', 'warn', 'error'],
});

async function main() {
  try {
    const r = await prisma.$queryRaw`SELECT 1 as ok`;
    console.log('OK', r);
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
