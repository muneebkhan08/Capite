// Generate with Prisma's published TypeScript generator and schema WASM.
const { getGenerators } = require("@prisma/internals");
const { PrismaClientTsGenerator } = require("@prisma/client-generator-ts");

async function main() {
  const generators = await getGenerators({
    schemaPath: "prisma/schema.prisma",
    registry: { "prisma-client": { type: "in-process", generator: new PrismaClientTsGenerator() } },
    cliCommand: "npm run generate",
    allowNoModels: false,
  });
  try {
    for (const generator of generators) await generator.generate();
  } finally {
    for (const generator of generators) generator.stop();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
