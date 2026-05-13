$env:DATABASE_URL = 'postgresql://u:p@127.0.0.1:5432/yadron?schema=public'
corepack pnpm -C apps/api exec prisma validate
