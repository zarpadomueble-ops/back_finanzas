#!/usr/bin/env node

const bcrypt = require('bcrypt');

async function main() {
  const password = process.argv[2];
  if (!password) {
    console.error('Uso: npm run hash-password -- "TU_PASSWORD"');
    process.exit(1);
  }

  const rounds = Number(process.env.BCRYPT_SALT_ROUNDS || 12);
  const hash = await bcrypt.hash(password, rounds);
  console.log(hash);
}

main().catch((error) => {
  console.error('No se pudo generar el hash:', error.message);
  process.exit(1);
});
