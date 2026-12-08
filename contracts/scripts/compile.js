#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const solc = require("solc");

const root = path.join(__dirname, "..");
const sourcePath = path.join(root, "src", "PayeerNexusToken.sol");
const artifactDir = path.join(root, "artifacts");
const artifactPath = path.join(artifactDir, "PayeerNexusToken.json");
const TOKEN_NAME = "payeer nexus"; // keep in sync with the ERC20 constructor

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

const input = {
  language: "Solidity",
  sources: {
    "src/PayeerNexusToken.sol": { content: fs.readFileSync(sourcePath, "utf8") },
  },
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

const contract = output.contracts["src/PayeerNexusToken.sol"].PayeerNexusToken;
const bytecode = "0x" + contract.evm.bytecode.object;
const deployedBytecode = "0x" + contract.evm.deployedBytecode.object;

const nameHex = Buffer.from(TOKEN_NAME, "utf8").toString("hex");
if (!bytecode.toLowerCase().includes(nameHex)) {
  console.error("The token name is not present in the creation bytecode.");
  process.exit(1);
}

fs.mkdirSync(artifactDir, { recursive: true });
fs.writeFileSync(
  artifactPath,
  JSON.stringify(
    {
      contractName: "PayeerNexusToken",
      compiler: solc.version(),
      source: "src/PayeerNexusToken.sol",
      abi: contract.abi,
      bytecode,
      deployedBytecode,
    },
    null,
    2
  )
);

console.log("Artifact:", artifactPath);
console.log("Compiler:", solc.version());
console.log("Creation bytecode bytes:", (bytecode.length - 2) / 2);
console.log("Deployed bytecode bytes:", (deployedBytecode.length - 2) / 2);
console.log("Name found in creation bytecode:", bytecode.toLowerCase().includes(nameHex));
