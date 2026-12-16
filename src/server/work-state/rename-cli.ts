import { openImportStore } from "./import-cli.js";

async function main() {
  const [id, fullName, ...extra] = process.argv.slice(2);
  if (!id || !fullName || extra.length) throw new Error();
  const { store, token } = openImportStore();
  try {
    await store.renameRepository(id, fullName, token);
    console.log(JSON.stringify({ repositoryId: id, fullName }));
  } finally {
    store.close();
  }
}

main().catch(() => {
  console.error(
    "Rename failed. Verify the database, read-only credential, repository ID and exact new ORISO name.",
  );
  process.exitCode = 1;
});
