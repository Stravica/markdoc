#!/usr/bin/env node

/**
 * Version update script for the MarkDoc project
 *
 * This script updates the version in all required files
 * according to semantic versioning rules. It supports:
 * - Standard version bumps (major, minor, patch)
 */

import fs from 'fs';
import semver from 'semver';

// Get params from args
const versionType = process.argv[2];

// Define valid version types
const validVersionTypes = ['major', 'minor', 'patch'];

if (!validVersionTypes.includes(versionType)) {
  console.error(
    `Invalid version type. Use one of: ${validVersionTypes.join(', ')}`
  );
  process.exit(1);
}

// Define file paths
const packageJsonPath = './package.json';
const cargoTomlPath = './src-tauri/Cargo.toml';
const tauriConfPath = './src-tauri/tauri.conf.json';

// Read package.json to get current version
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
const currentVersion = packageJson.version;

// Calculate new version
const newVersion = semver.inc(currentVersion, versionType);

if (!newVersion) {
  console.error('Failed to determine new version');
  process.exit(1);
}

// Output version change
console.log(`Version change: ${currentVersion} → ${newVersion}`);

// Update package.json
try {
  packageJson.version = newVersion;
  fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2) + '\n');
  console.log(`Updated ${packageJsonPath} to version ${newVersion}`);
} catch (error) {
  console.error(`Error updating ${packageJsonPath}: ${error.message}`);
  process.exit(1);
}

// Update Cargo.toml
try {
  let cargoToml = fs.readFileSync(cargoTomlPath, 'utf8');
  // Replace version line in TOML file
  cargoToml = cargoToml.replace(
    /^version = ".*"$/m,
    `version = "${newVersion}"`
  );
  fs.writeFileSync(cargoTomlPath, cargoToml);
  console.log(`Updated ${cargoTomlPath} to version ${newVersion}`);
} catch (error) {
  console.error(`Error updating ${cargoTomlPath}: ${error.message}`);
  process.exit(1);
}

// Update tauri.conf.json
try {
  const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
  tauriConf.version = newVersion;
  fs.writeFileSync(tauriConfPath, JSON.stringify(tauriConf, null, 2) + '\n');
  console.log(`Updated ${tauriConfPath} to version ${newVersion}`);
} catch (error) {
  console.error(`Error updating ${tauriConfPath}: ${error.message}`);
  process.exit(1);
}

console.log('\nAll version files updated successfully!');
