#!/usr/bin/env node
/**
 * Disposable WordPress sites for emulated test runs, on WordPress Playground.
 *
 *   site.mjs base     [--wp beta] [--refresh]
 *       Builds (once) the seeded base site: Ipsum theme, realistic content.
 *   site.mjs baseline --repo <gutenberg checkout> [--ref origin/trunk] [--at <commit>]
 *       Prints the path of a built Gutenberg at the merge-base with trunk (or
 *       at exactly --at), cloning and building it first if needed (slow).
 *   site.mjs start    --run <dir> --gutenberg <dir|none> [--wp beta] [--experiments a,b] [--port n]
 *       Clones the base site into the run folder and serves it, signed in.
 *   site.mjs stop     --run <dir>
 *   site.mjs state    --run <dir> [--check <name>] [--as <login>]
 *       Prints the site's state (or a check's result) as JSON.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, ENGINE, die, freePort, parseArgs, readJson, run, sleep, writeJson } from './lib/common.mjs';

const PLAYGROUND = path.join( ENGINE, 'node_modules', '.bin', 'wp-playground-cli' );
const SEED = path.join( ENGINE, 'content', 'seed.php' );
const IPSUM = 'https://github-proxy.com/proxy/?repo=WordPress/ipsum&branch=trunk';

const args = parseArgs( process.argv.slice( 2 ) );
const command = args._[ 0 ];
const wp = args.wp || 'beta';

function baseDir() {
	const hash = crypto.createHash( 'sha1' ).update( fs.readFileSync( SEED ) ).digest( 'hex' ).slice( 0, 8 );
	return path.join( CACHE, 'base', `${ wp }-${ hash }` );
}

/** Starts Playground and resolves once it serves; returns the child and URL. */
async function serve( { port, mounts = [], mountsBefore = [], blueprint, installMode, login, logFile, detached } ) {
	const bpFile = path.join( path.dirname( logFile ), 'blueprint.json' );
	writeJson( bpFile, blueprint );
	const cliArgs = [
		'server',
		`--port=${ port }`,
		`--wp=${ wp }`,
		'--php=8.3',
		`--blueprint=${ bpFile }`,
		`--wordpress-install-mode=${ installMode }`,
		'--verbosity=normal',
		...mountsBefore.map( ( m ) => `--mount-before-install=${ m }` ),
		...mounts.map( ( m ) => `--mount=${ m }` ),
	];
	if ( login ) {
		cliArgs.push( '--login' );
	}
	const log = fs.openSync( logFile, 'a' );
	const child = spawn( PLAYGROUND, cliArgs, { stdio: [ 'ignore', log, log ], detached } );
	const url = `http://127.0.0.1:${ port }`;
	const deadline = Date.now() + 6 * 60 * 1000;
	while ( Date.now() < deadline ) {
		if ( child.exitCode !== null ) {
			throw new Error( `Playground exited early; see ${ logFile }` );
		}
		const text = fs.readFileSync( logFile, 'utf8' );
		if ( /running on|Ready!|listening/i.test( text ) ) {
			try {
				const res = await fetch( url + '/?rest_route=/', { redirect: 'manual' } );
				if ( res.status < 500 ) {
					return { child, url };
				}
			} catch {}
		}
		await sleep( 1000 );
	}
	child.kill();
	throw new Error( `Playground did not start in time; see ${ logFile }` );
}

async function base() {
	const dir = baseDir();
	const wpDir = path.join( dir, 'wordpress' );
	if ( fs.existsSync( path.join( dir, 'ready' ) ) && ! args.refresh ) {
		console.log( wpDir );
		return wpDir;
	}
	fs.rmSync( dir, { recursive: true, force: true } );
	fs.mkdirSync( wpDir, { recursive: true } );
	const blueprint = {
		steps: [
			{ step: 'installTheme', themeData: { resource: 'url', url: IPSUM }, options: { activate: true } },
			{ step: 'runPHP', code: fs.readFileSync( SEED, 'utf8' ) },
		],
	};
	const port = await freePort( 9470 );
	const { child } = await serve( {
		port,
		mountsBefore: [ `${ wpDir }:/wordpress` ],
		blueprint,
		installMode: 'download-and-install',
		logFile: path.join( dir, 'build.log' ),
	} );
	child.kill();
	await sleep( 1500 );
	// installTheme leaves a second copy named after its source URL; a person would see two Ipsums.
	const themes = path.join( wpDir, 'wp-content', 'themes' );
	for ( const name of fs.readdirSync( themes ) ) {
		if ( name.startsWith( 'https-' ) ) {
			fs.rmSync( path.join( themes, name ), { recursive: true, force: true } );
		}
	}
	if ( ! fs.existsSync( path.join( wpDir, 'wp-content', 'themes', 'ipsum' ) ) ) {
		die( `Base site has no Ipsum theme; see ${ path.join( dir, 'build.log' ) }` );
	}
	fs.writeFileSync( path.join( dir, 'ready' ), new Date().toISOString() );
	console.log( wpDir );
	return wpDir;
}

async function baseline() {
	const repo = path.resolve( args.repo || process.cwd() );
	const ref = args.ref || 'origin/trunk';
	// --at builds exactly that commit; otherwise the merge-base of HEAD with trunk.
	const sha = args.at
		? ( await run( 'git', [ '-C', repo, 'rev-parse', '--verify', `${ args.at }^{commit}` ] ) ).trim()
		: ( await run( 'git', [ '-C', repo, 'merge-base', 'HEAD', ref ] ) ).trim();
	const dir = path.join( CACHE, 'gutenberg', sha.slice( 0, 12 ) );
	if ( fs.existsSync( path.join( dir, 'build', 'blocks' ) ) && fs.existsSync( path.join( dir, '.emulated-testing-built' ) ) ) {
		console.log( dir );
		return;
	}
	const log = path.join( CACHE, 'gutenberg', `${ sha.slice( 0, 12 ) }.log` );
	fs.mkdirSync( path.dirname( log ), { recursive: true } );
	console.error( `Building Gutenberg at ${ sha.slice( 0, 12 ) }${ args.at ? '' : ` (the merge-base with ${ ref })` }. This takes several minutes the first time; log: ${ log }` );
	const steps = [
		[ 'git', [ 'clone', '--local', '--no-checkout', '--quiet', repo, dir ] ],
		[ 'git', [ '-C', dir, 'checkout', '--quiet', '--detach', sha ] ],
		[ 'npm', [ 'ci', '--no-audit', '--no-fund' ], { cwd: dir } ],
		[ 'npm', [ 'run', 'build' ], { cwd: dir } ],
	];
	if ( fs.existsSync( dir ) && ! fs.existsSync( path.join( dir, '.git' ) ) ) {
		fs.rmSync( dir, { recursive: true, force: true } );
	}
	for ( const [ cmd, cmdArgs, opts ] of steps ) {
		if ( cmd === 'git' && cmdArgs[ 0 ] === 'clone' && fs.existsSync( dir ) ) {
			continue;
		}
		fs.appendFileSync( log, `\n$ ${ cmd } ${ cmdArgs.join( ' ' ) }\n` );
		const out = await run( cmd, cmdArgs, { ...opts, env: process.env } ).catch( ( e ) => {
			fs.appendFileSync( log, e.message );
			die( `${ cmd } ${ cmdArgs[ 0 ] } failed; see ${ log }` );
		} );
		fs.appendFileSync( log, out.slice( -20000 ) );
	}
	fs.writeFileSync( path.join( dir, '.emulated-testing-built' ), sha );
	console.log( dir );
}

async function gitDescribe( dir ) {
	try {
		const sha = ( await run( 'git', [ '-C', dir, 'rev-parse', '--short=10', 'HEAD' ] ) ).trim();
		const dirty = ( await run( 'git', [ '-C', dir, 'status', '--porcelain', '--untracked-files=no' ] ) ).trim();
		const branch = ( await run( 'git', [ '-C', dir, 'rev-parse', '--abbrev-ref', 'HEAD' ] ) ).trim();
		return { sha, branch, dirty: dirty.length > 0 };
	} catch {
		return null;
	}
}

async function start() {
	const runDir = path.resolve( args.run || die( '--run is required' ) );
	const gutenberg = args.gutenberg || die( '--gutenberg <dir|none> is required' );
	const wpBase = path.join( baseDir(), 'wordpress' );
	if ( ! fs.existsSync( path.join( baseDir(), 'ready' ) ) ) {
		die( `No base site for --wp ${ wp } yet. Run: site.mjs base --wp ${ wp }` );
	}
	const wpDir = path.join( runDir, 'wordpress' );
	fs.mkdirSync( runDir, { recursive: true } );
	if ( ! fs.existsSync( wpDir ) ) {
		// An APFS clone is instant and costs no disk; fall back to a copy elsewhere.
		await run( 'cp', [ '-cR', wpBase, wpDir ] ).catch( () => run( 'cp', [ '-R', wpBase, wpDir ] ) );
	}
	fs.mkdirSync( path.join( wpDir, 'wp-content', 'mu-plugins' ), { recursive: true } );
	fs.mkdirSync( path.join( wpDir, 'wp-content', 'emulated-testing-checks' ), { recursive: true } );
	fs.copyFileSync( path.join( ENGINE, 'wp', 'emulated-testing-checks.php' ), path.join( wpDir, 'wp-content', 'mu-plugins', 'emulated-testing-checks.php' ) );

	const steps = [];
	const mounts = [];
	let plugin = null;
	if ( gutenberg !== 'none' ) {
		const gDir = path.resolve( gutenberg );
		if ( ! fs.existsSync( path.join( gDir, 'gutenberg.php' ) ) || ! fs.existsSync( path.join( gDir, 'build' ) ) ) {
			die( `${ gDir } is not a built Gutenberg checkout (needs gutenberg.php and build/)` );
		}
		mounts.push( `${ gDir }:/wordpress/wp-content/plugins/gutenberg` );
		steps.push( { step: 'activatePlugin', pluginPath: 'gutenberg/gutenberg.php' } );
		plugin = { dir: gDir, ...( await gitDescribe( gDir ) ) };
	}
	const experiments = args.experiments ? String( args.experiments ).split( ',' ).filter( Boolean ) : [];
	if ( experiments.length ) {
		const list = experiments.map( ( e ) => `'${ e.replace( /[^a-z0-9-]/gi, '' ) }' => 1` ).join( ', ' );
		steps.push( {
			step: 'runPHP',
			code: `<?php require_once 'wordpress/wp-load.php'; update_option( 'gutenberg-experiments', array_merge( (array) get_option( 'gutenberg-experiments', array() ), array( ${ list } ) ) );`,
		} );
	}
	const port = args.port ? Number( args.port ) : await freePort( 9480 );
	const logFile = path.join( runDir, 'site.log' );
	const { child, url } = await serve( {
		port,
		mountsBefore: [ `${ wpDir }:/wordpress` ],
		mounts,
		blueprint: { steps },
		installMode: 'install-from-existing-files-if-needed',
		login: true,
		logFile,
		detached: true,
	} );
	child.unref();
	const info = { pid: child.pid, url, port, wp, gutenberg: plugin, experiments, started: new Date().toISOString() };
	writeJson( path.join( runDir, 'site.json' ), info );
	console.log( JSON.stringify( info ) );
	process.exit( 0 );
}

function stop() {
	const runDir = path.resolve( args.run || die( '--run is required' ) );
	const info = readJson( path.join( runDir, 'site.json' ), null );
	if ( ! info ) {
		return;
	}
	for ( const target of [ -info.pid, info.pid ] ) {
		try {
			process.kill( target, 'SIGTERM' );
		} catch {}
	}
	console.log( `stopped ${ info.url }` );
}

async function state() {
	const runDir = path.resolve( args.run || die( '--run is required' ) );
	const info = readJson( path.join( runDir, 'site.json' ) );
	const route = args.check ? `/emulated-testing/v1/check/${ args.check }` : '/emulated-testing/v1/state';
	const as = args.as ? `&as=${ encodeURIComponent( args.as ) }` : '';
	// Playground signs in every new visitor with a redirect; say it already happened.
	const res = await fetch( `${ info.url }/?rest_route=${ encodeURIComponent( route ) }${ as }`, {
		headers: { cookie: 'playground_auto_login_already_happened=1' },
	} );
	console.log( JSON.stringify( await res.json(), null, '\t' ) );
}

const commands = { base, baseline, start, stop, state };
if ( ! commands[ command ] ) {
	die( 'usage: site.mjs base|baseline|start|stop|state …' );
}
Promise.resolve().then( commands[ command ] ).catch( ( e ) => die( e.message ) );
