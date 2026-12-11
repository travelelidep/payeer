#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const solc = require("solc");

const root = path.join(__dirname, "..");
const artifactDir = path.join(root, "artifacts");
const CONTRACTS = [
  { name: "PayeerNexusToken", source: "src/PayeerNexusToken.sol" },
  { name: "PayeerNexusTokenV2", source: "src/PayeerNexusTokenV2.sol" },
];
const TOKEN_NAME = "payeer nexus";

function resolveImport(importPath) {
  const candidates = [
    path.join(root, "node_modules", importPath),
    path.join(root, "..", "node_modules", importPath),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return { contents: fs.readFileSync(candidate, "utf8") };
    }
  }
  return { error: "File not found: " + importPath };
}

const sources = {};
for (const contract of CONTRACTS) {
  sources[contract.source] = { content: fs.readFileSync(path.join(root, contract.source), "utf8") };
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

const errors = (output.errors || []).filter((entry) => entry.severity === "error");
for (const warning of (output.errors || []).filter((entry) => entry.severity !== "error")) {
  console.warn(warning.formattedMessage.trim());
}
if (errors.length) {
  for (const error of errors) console.error(error.formattedMessage.trim());
  process.exit(1);
}

const nameHex = Buffer.from(TOKEN_NAME, "utf8").toString("hex");
for (const { name, source } of CONTRACTS) {
  const contract = output.contracts[source][name];
  if (!contract) {
    console.error("Missing compiled contract: " + name);
    process.exit(1);
  }
  const bytecode = "0x" + contract.evm.bytecode.object;
  const deployedBytecode = "0x" + contract.evm.deployedBytecode.object;
  if (!bytecode.toLowerCase().includes(nameHex)) {
    console.error("The token name is not present in the creation bytecode of " + name);
    process.exit(1);
  }
  const artifactPath = path.join(artifactDir, name + ".json");
  fs.mkdirSync(artifactDir, { recursive: true });
  fs.writeFileSync(
    artifactPath,
    JSON.stringify(
      {
        contractName: name,
        compiler: solc.version(),
        source,
        abi: contract.abi,
        bytecode,
        deployedBytecode,
      },
      null,
      2
    )
  );
  console.log("Artifact:", artifactPath);
  console.log("Creation bytecode bytes:", (bytecode.length - 2) / 2);
  console.log("Deployed bytecode bytes:", (deployedBytecode.length - 2) / 2);
}
console.log("Compiler:", solc.version());
