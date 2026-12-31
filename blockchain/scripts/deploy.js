const hre = require("hardhat");

async function main() {
  const VaultChain = await hre.ethers.getContractFactory("VaultChain");
  const vaultChain = await VaultChain.deploy();
  await vaultChain.waitForDeployment();

  const address = await vaultChain.getAddress();
  console.log(`VaultChain deployed to: ${address}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
