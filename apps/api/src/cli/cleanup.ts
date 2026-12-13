// Limpieza de datos obsoletos (borrados lógicos antiguos, invitaciones y sesiones caducadas, adjuntos huérfanos).
// Se ejecuta sola al arrancar la API y cada 6 horas; esto es para lanzarla a mano o ver qué borraría.
//   desarrollo: npm run cleanup -w @colegasco/api [-- --dry-run]
//   producción: dc exec api npm run cleanup -w @colegasco/api [-- --dry-run]
import { runCleanup, TOMBSTONE_DAYS } from "../cleanup.js";
import { pool, waitForDb } from "../db.js";

const dryRun = process.argv.includes("--dry-run");
await waitForDb();
const results = await runCleanup(dryRun);
await pool.end();

console.log(`\n${dryRun ? "Se borraría (simulación)" : "Borrado"} — marcas de borrado de más de ${TOMBSTONE_DAYS} días:\n`);
for (const r of results) console.log(`  ${String(r.count).padStart(6)}  ${r.name}`);
console.log();
