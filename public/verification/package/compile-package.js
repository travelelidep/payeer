const fs = require("fs");
const path = require("path");
const solc = require("solc");

const ROOT = __dirname;
const MAIN = "src/PayeerNexusTokenV2.sol";
const CONTRACT = "PayeerNexusTokenV2";
const artifact = JSON.parse(fs.readFileSync(path.join(ROOT, "artifact", "PayeerNexusTokenV2.json"), "utf8"));

const expectedVersion = "0.8.20+commit.a1b79de6";
if (!solc.version().includes(expectedVersion)) {
  console.error("Wrong solc version:", solc.version());
  console.error("Install solc@0.8.20 and retry.");
  process.exit(1);
}

const sources = {
  [MAIN]: { content: fs.readFileSync(path.join(ROOT, "sources", MAIN), "utf8") },
};

function resolveImport(importPath) {
  const file = path.join(ROOT, "sources", importPath);
  if (!fs.existsSync(file)) return { error: "File not found: " + importPath };
  return { contents: fs.readFileSync(file, "utf8") };
}

const input = {
  language: "Solidity",
  sources,
  settings: {
    optimizer: { enabled: true, runs: 200 },
    viaIR: true,
    evmVersion: "shanghai",
    outputSelection: {
      "*": {
        "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"],
      },
    },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input), { import: resolveImport }));
const errors = (output.errors || []).filter((e) => e.severity === "error");
if (errors.length) {
  errors.forEach((e) => console.error(e.formattedMessage));
  process.exit(1);
}

const contract = output.contracts[MAIN][CONTRACT];
const deployed = contract.evm.deployedBytecode.object.toLowerCase();
const creation = contract.evm.bytecode.object.toLowerCase();
const artifactDeployed = artifact.deployedBytecode.slice(2).toLowerCase();
const artifactCreation = artifact.bytecode.slice(2).toLowerCase();

fs.writeFileSync(path.join(ROOT, "recompiled-deployed-bytecode.txt"), deployed + "\n");
fs.writeFileSync(path.join(ROOT, "recompiled-creation-bytecode.txt"), creation + "\n");

console.log("solc:", solc.version());
console.log("runtime bytes:", deployed.length / 2);
console.log("creation bytes:", creation.length / 2);
console.log("runtime match:", deployed === artifactDeployed);
console.log("creation match:", creation === artifactCreation);

if (deployed === artifactDeployed && creation === artifactCreation) {
  console.log("MATCH: the package reproduces the exact deployment artifact.");
  process.exit(0);
}

console.error("MISMATCH: the package does not reproduce the artifact.");
process.exit(2);
