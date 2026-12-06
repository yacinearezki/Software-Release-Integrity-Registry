// Automated tests for ReleaseRegistry.
// Covers: role-based access control (contract-level rejection), append-only
// behaviour, publish/revoke lifecycle, duplicate and revocation guards, events
// and the verifyDownload read path.
const { expect } = require('chai');
const { ethers } = require('hardhat');

const sha = (hex) => ethers.id(hex); // keccak256 of a string, used as a stand-in artifact hash
const H1 = sha('meshrelay-1.0.0.zip');
const H2 = sha('meshrelay-1.0.1.zip');

async function deploy() {
  const [admin, maintainer, stranger] = await ethers.getSigners();
  const Registry = await ethers.getContractFactory('ReleaseRegistry');
  const registry = await Registry.deploy(admin.address);
  await registry.waitForDeployment();
  return { registry, admin, maintainer, stranger };
}

describe('ReleaseRegistry - roles and access control', function () {
  it('assigns admin and maintainer to the deployer', async function () {
    const { registry, admin } = await deploy();
    expect(await registry.admin()).to.equal(admin.address);
    expect(await registry.isMaintainer(admin.address)).to.equal(true);
  });

  it('rejects publish from an address without the maintainer role', async function () {
    const { registry, stranger } = await deploy();
    await expect(
      registry.connect(stranger).publish('app', '1.0.0', H1)
    ).to.be.revertedWithCustomError(registry, 'NotMaintainer');
  });

  it('rejects revoke from an address without the maintainer role', async function () {
    const { registry, stranger } = await deploy();
    await expect(
      registry.connect(stranger).revoke('app', '1.0.0')
    ).to.be.revertedWithCustomError(registry, 'NotMaintainer');
  });

  it('rejects admin-only functions from non-admins', async function () {
    const { registry, maintainer, stranger } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await expect(
      registry.connect(maintainer).grantMaintainer(stranger.address)
    ).to.be.revertedWithCustomError(registry, 'NotAdmin');
    await expect(
      registry.connect(stranger).transferAdmin(stranger.address)
    ).to.be.revertedWithCustomError(registry, 'NotAdmin');
  });

  it('admin can grant and revoke maintainers; revoked maintainer loses access', async function () {
    const { registry, admin, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    expect(await registry.isMaintainer(maintainer.address)).to.equal(true);

    await registry.connect(maintainer).publish('app', '1.0.0', H1);
    await registry.revokeMaintainer(maintainer.address);
    expect(await registry.isMaintainer(maintainer.address)).to.equal(false);

    await expect(
      registry.connect(maintainer).publish('app', '1.0.1', H2)
    ).to.be.revertedWithCustomError(registry, 'NotMaintainer');

    // admin cannot revoke itself, so a maintainer always remains
    await expect(
      registry.connect(admin).revokeMaintainer(admin.address)
    ).to.be.revertedWithCustomError(registry, 'NotAdmin');
  });
});

describe('ReleaseRegistry - publish lifecycle', function () {
  it('stores a publish entry with hash, author and timestamp', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1);

    expect(await registry.entryCount()).to.equal(1n);
    const e = await registry.getEntry(0);
    expect(e.kind).to.equal(0n); // Kind.Publish
    expect(e.product).to.equal('MeshRelay');
    expect(e.version).to.equal('1.0.0');
    expect(e.fileHash).to.equal(H1);
    expect(e.author).to.equal(maintainer.address);
    expect(e.timestamp).to.be.gt(0n);
  });

  it('rejects duplicate (product, version) pairs', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1);
    await expect(
      registry.connect(maintainer).publish('MeshRelay', '1.0.0', H2)
    ).to.be.revertedWithCustomError(registry, 'DuplicateRelease');
  });

  it('rejects the zero hash', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await expect(
      registry.connect(maintainer).publish('MeshRelay', '1.0.0', ethers.ZeroHash)
    ).to.be.revertedWithCustomError(registry, 'ZeroHash');
  });

  it('emits ReleasePublished', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await expect(registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1))
      .to.emit(registry, 'ReleasePublished')
      .withArgs(await registry.releaseIdOf('MeshRelay', '1.0.0'), 'MeshRelay', '1.0.0', H1, maintainer.address, 0);
  });

  it('same version of different products is allowed; same product different versions too', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1);
    await registry.connect(maintainer).publish('VaultGate', '1.0.0', H2);
    await registry.connect(maintainer).publish('MeshRelay', '1.0.1', H2);
    expect(await registry.entryCount()).to.equal(3n);
  });
});

describe('ReleaseRegistry - revocation', function () {
  it('appends a revoke entry and marks the release revoked', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1);
    await registry.connect(maintainer).revoke('MeshRelay', '1.0.0');

    expect(await registry.entryCount()).to.equal(2n);
    const [, revokeIndex, fileHash, revoked] = await registry.getRelease('MeshRelay', '1.0.0');
    expect(revoked).to.equal(true);
    expect(revokeIndex).to.equal(1n);
    expect(fileHash).to.equal(H1); // publish entry is untouched
    const e = await registry.getEntry(1);
    expect(e.kind).to.equal(1n); // Kind.Revoke
    expect(e.author).to.equal(maintainer.address);
  });

  it('refuses to revoke a release that was never published', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await expect(
      registry.connect(maintainer).revoke('Ghost', '9.9.9')
    ).to.be.revertedWithCustomError(registry, 'ReleaseNotFound');
  });

  it('refuses a second revocation', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1);
    await registry.connect(maintainer).revoke('MeshRelay', '1.0.0');
    await expect(
      registry.connect(maintainer).revoke('MeshRelay', '1.0.0')
    ).to.be.revertedWithCustomError(registry, 'AlreadyRevoked');
  });

  it('emits ReleaseRevoked', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1);
    await expect(registry.connect(maintainer).revoke('MeshRelay', '1.0.0'))
      .to.emit(registry, 'ReleaseRevoked')
      .withArgs(await registry.releaseIdOf('MeshRelay', '1.0.0'), H1, maintainer.address, 1);
  });
});

describe('ReleaseRegistry - verification and append-only guarantees', function () {
  it('verifyDownload accepts a matching hash on a live release', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1);
    const [ok, revoked] = await registry.verifyDownload('MeshRelay', '1.0.0', H1);
    expect(ok).to.equal(true);
    expect(revoked).to.equal(false);
  });

  it('verifyDownload rejects a tampered file hash', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1);
    const [ok] = await registry.verifyDownload('MeshRelay', '1.0.0', H2);
    expect(ok).to.equal(false);
  });

  it('verifyDownload fails for an unknown release and for a revoked release', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    const [okUnknown] = await registry.verifyDownload('Ghost', '9.9.9', H1);
    expect(okUnknown).to.equal(false);

    await registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1);
    await registry.connect(maintainer).revoke('MeshRelay', '1.0.0');
    const [okRevoked, revoked] = await registry.verifyDownload('MeshRelay', '1.0.0', H1);
    expect(okRevoked).to.equal(false);
    expect(revoked).to.equal(true);
  });

  it('log is append-only: entries never change and count only grows', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1);
    const before = await registry.getEntry(0);

    await registry.connect(maintainer).publish('MeshRelay', '1.0.1', H2);
    await registry.connect(maintainer).revoke('MeshRelay', '1.0.0');

    const after = await registry.getEntry(0);
    expect(after.fileHash).to.equal(before.fileHash);
    expect(after.kind).to.equal(before.kind);
    expect(after.product).to.equal(before.product);
    expect(await registry.entryCount()).to.equal(3n); // 2 publishes + 1 revoke
  });

  it('getEntry rejects out-of-range indexes', async function () {
    const { registry, maintainer } = await deploy();
    await registry.grantMaintainer(maintainer.address);
    await registry.connect(maintainer).publish('MeshRelay', '1.0.0', H1);
    await expect(
      registry.getEntry(5)
    ).to.be.revertedWithCustomError(registry, 'ReleaseNotFound');
  });
});
