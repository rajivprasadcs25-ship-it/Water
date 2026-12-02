require('dotenv').config({ path: require('node:path').resolve(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs');
const { Client } = require('pg');
const readline = require('node:readline');

function readPassword() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Run this command in an interactive terminal.');
  return new Promise((resolve, reject) => {
    let value = '';
    readline.emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdout.write('Password: ');
    const onKeypress = (character, key) => {
      if (key.ctrl && key.name === 'c') {
        cleanup();
        reject(new Error('Cancelled.'));
      } else if (key.name === 'return' || key.name === 'enter') {
        cleanup();
        process.stdout.write('\n');
        resolve(value);
      } else if (key.name === 'backspace') {
        value = value.slice(0, -1);
      } else if (!key.ctrl && !key.meta && character) {
        value += character;
      }
    };
    const cleanup = () => {
      process.stdin.off('keypress', onKeypress);
      process.stdin.setRawMode(false);
      process.stdin.pause();
    };
    process.stdin.on('keypress', onKeypress);
    process.stdin.resume();
  });
}

async function main() {
  const [role, fullName, email] = process.argv.slice(2);
  if (!['admin', 'staff'].includes(role) || !fullName || !email) {
    console.error('Usage: node backend/provision-account.js <admin|staff> "Full Name" email@example.com');
    process.exitCode = 1;
    return;
  }
  const password = await readPassword();
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');

  const client = new Client(
    process.env.DATABASE_URL
      ? { connectionString: process.env.DATABASE_URL }
      : {
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT) || 5432,
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'jalmitra',
      },
  );
  try {
    await client.connect();
    const hash = await bcrypt.hash(password, 12);
    await client.query('INSERT INTO users (full_name, email, password_hash, role) VALUES ($1, $2, $3, $4)', [fullName.trim(), email.trim().toLowerCase(), hash, role]);
    console.log(`Created ${role} account for ${email.trim().toLowerCase()}.`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  if (error.code === '23505') console.error('That email address already has an account.');
  else console.error(`Could not create account: ${error.message}`);
  process.exitCode = 1;
});
