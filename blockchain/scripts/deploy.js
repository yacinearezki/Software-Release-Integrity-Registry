// Deploy ReleaseRegistry to a local network and print the address.
// The printed address must be pasted into src/contract-config.json so the
// browser front-end (contract.html) can talk to the contract via MetaMask.
const hre = require('hardhat');

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log('Deployer:', deployer.address);

  const Registry = await hre.ethers.getContractFactory('ReleaseRegistry');
  const registry = await Registry.deploy(deployer.address);
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  console.log('ReleaseRegistry deployed to:', address);

  const fs = require('fs');
  const path = require('path');
  const out = path.join(__dirname, '..', '..', 'src', 'contract-config.json');
  fs.writeFileSync(out, JSON.stringify({ address, chainId: 31337, network: 'localhost' }, null, 2) + '\n');
  console.log('Wrote', out);
}

main().catch((err) => { console.error(err); process.exit(1); });
