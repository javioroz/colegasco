// Genera un enlace para restablecer la contraseña de un usuario (por si nadie del grupo puede hacerlo).
//   desarrollo: npm run reset-password -w @colegasco/api <usuario> [minutos]
//   producción: dc exec api npm run reset-password -w @colegasco/api <usuario> [minutos]
import { pool, waitForDb } from "../db.js";
import { createPasswordReset } from "../passwords.js";

const username = process.argv[2];
const minutes = Number(process.argv[3] ?? 60);
if (!username || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
  console.error("Uso: npm run reset-password <usuario> [minutos de validez, 1-1440]");
  process.exit(1);
}

await waitForDb();
const u = await pool.query("SELECT id FROM users WHERE username = $1", [username]);
if (!u.rows[0]) {
  console.error(`No existe el usuario "${username}".`);
  await pool.end();
  process.exit(1);
}
const { code } = await createPasswordReset(u.rows[0].id, null, minutes * 60_000);
await pool.end();

console.log(`\nEnlace de restablecimiento para ${username} (un solo uso, válido ${minutes} min):\n`);
console.log(`  ${process.env.DOMAIN ? `https://${process.env.DOMAIN}` : "http://localhost:5173"}/reset/${code}\n`);
