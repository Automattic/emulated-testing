import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ENGINE = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
export const CACHE = process.env.EMULATED_TESTING_CACHE || path.join( os.homedir(), '.cache', 'emulated-testing' );

export function die( message ) {
	console.error( `emulated-testing: ${ message }` );
	process.exit( 1 );
}

export function readJson( file, fallback ) {
	try {
		return JSON.parse( fs.readFileSync( file, 'utf8' ) );
	} catch {
		if ( fallback !== undefined ) {
			return fallback;
		}
		throw new Error( `Cannot read ${ file }` );
	}
}

export function writeJson( file, data ) {
	fs.mkdirSync( path.dirname( file ), { recursive: true } );
	fs.writeFileSync( file, JSON.stringify( data, null, '\t' ) + '\n' );
}

/** Parses `--key value` and `--flag` pairs; the rest are positional. */
export function parseArgs( argv ) {
	const args = { _: [] };
	for ( let i = 0; i < argv.length; i++ ) {
		const a = argv[ i ];
		if ( a.startsWith( '--' ) ) {
			const key = a.slice( 2 );
			const next = argv[ i + 1 ];
			if ( next === undefined || next.startsWith( '--' ) ) {
				args[ key ] = true;
			} else {
				args[ key ] = next;
				i++;
			}
		} else {
			args._.push( a );
		}
	}
	return args;
}

export function run( cmd, cmdArgs, opts = {} ) {
	return new Promise( ( resolve, reject ) => {
		const child = spawn( cmd, cmdArgs, { stdio: [ 'ignore', 'pipe', 'pipe' ], ...opts } );
		let out = '';
		let err = '';
		child.stdout.on( 'data', ( d ) => ( out += d ) );
		child.stderr.on( 'data', ( d ) => ( err += d ) );
		child.on( 'close', ( code ) =>
			code === 0 ? resolve( out ) : reject( new Error( `${ cmd } exited ${ code }: ${ err.slice( -2000 ) }` ) )
		);
	} );
}

export async function freePort( start = 9480 ) {
	const net = await import( 'node:net' );
	for ( let port = start; port < start + 200; port++ ) {
		const ok = await new Promise( ( resolve ) => {
			const s = net.createServer();
			s.once( 'error', () => resolve( false ) );
			s.listen( port, () => s.close( () => resolve( true ) ) );
		} );
		if ( ok ) {
			return port;
		}
	}
	throw new Error( 'No free port' );
}

export const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
