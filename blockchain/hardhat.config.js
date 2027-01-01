require("@nomicfoundation/hardhat-toolbox");

const networks = {
  hardhat: {
    chainId: 1337,
  },
  localhost: {
    url: process.env.HARDHAT_RPC_URL || "http://127.0.0.1:8545",
    chainId: 1337,
  },
};

if (process.env.SEPOLIA_RPC_URL && process.env.DEPLOYER_PRIVATE_KEY) {
  networks.sepolia = {
    url: process.env.SEPOLIA_RPC_URL,
    accounts: [process.env.DEPLOYER_PRIVATE_KEY],
  };
}

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.20",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks,
};
