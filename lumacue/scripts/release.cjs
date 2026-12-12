#!/usr/bin/env node
'use strict'
/**
 * npm run release [patch|minor|major]   (default: patch, e.g. 0.3.0 → 0.3.1)
 *
 * Makes a new version of the desktop app from what is committed on main:
 *   1. checks you're on main with nothing uncommitted, and runs the checks (npm run check)
 *   2. bumps the version in package.json and package-lock.json
 *   3. commits "Release vX.Y.Z", tags vX.Y.Z and pushes both to GitHub
 * GitHub Actions (.github/workflows/desktop-release.yml) then builds the Windows .exe,
 * the macOS .dmg and the Linux installers and publishes them as release vX.Y.Z (about 15 minutes).
 */
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const APP = path.join(__dirname, '..')
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: APP, stdio: 'inherit', shell: process.platform === 'win32' && cmd === 'npm', ...opts })
const out = (cmd, args) => execFileSync(cmd, args, { cwd: APP, encoding: 'utf8' }).trim()
const fail = (msg) => { console.error(`\n✖ ${msg}\n`); process.exit(1) }

const bump = process.argv[2] || 'patch'
if (!['patch', 'minor', 'major'].includes(bump)) fail('Use: npm run release [patch|minor|major]')

const branch = out('git', ['rev-parse', '--abbrev-ref', 'HEAD'])
if (branch !== 'main') fail(`You're on "${branch}". Merge your changes into main first, then run this on main.`)
if (out('git', ['status', '--porcelain'])) fail('There are uncommitted changes. Commit (or stash) them first.')
run('git', ['pull', '--ff-only'])

if (!process.argv.includes('--skip-check')) run('npm', ['run', 'check'])

run('npm', ['version', bump, '--no-git-tag-version'])
const version = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')).version
const tag = `v${version}`
if (out('git', ['tag', '--list', tag])) fail(`Tag ${tag} already exists.`)

run('git', ['add', 'package.json', 'package-lock.json'])
run('git', ['commit', '-m', `Release ${tag}`])
run('git', ['tag', '-a', tag, '-m', `LumaCue ${tag}`])
run('git', ['push', 'origin', 'main', tag])

console.log(`\n✓ Pushed ${tag}. GitHub is building the installers now (about 15 minutes):`)
console.log('  https://github.com/aswinsamuel-codes/LumaCue/actions')
console.log(`  Then: https://github.com/aswinsamuel-codes/LumaCue/releases/tag/${tag}`)
console.log(`  On each laptop: download LumaCue-Setup-${version}-win-x64.exe (or the .dmg) from that page and install it over the old one.\n`)
