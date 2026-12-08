#!/usr/bin/env node
/**
 * Short, shareable clips from run videos.
 *
 *   clips.mjs clip <run> --out <file.mp4> [--width 960] [--speed 1.5]
 *       One run with the waiting cut out: every action, a moment either side.
 *   clips.mjs pair <runA> <runB> --out <file.mp4> [--labels "Trunk|This PR"] [--speed …]
 *       Two runs side by side, labelled, padded to the same length, at one
 *       speed: faster than 1.5× only when the longer run would pass a minute.
 *
 * Output is H.264 MP4, small enough to drop into a GitHub comment (under 10 MB).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { ENGINE, die, parseArgs, run } from './lib/common.mjs';

const args = parseArgs( process.argv.slice( 2 ) );
const [ command, ...runs ] = args._;
const width = Number( args.width || 960 );
// Kept moments play a little fast: long runs stay watchable, motion stays legible.
const SPEED = 1.5;
const MAX_SPEED = 3;
const TARGET_SECONDS = 60;

function readLog( runDir ) {
	return fs
		.readFileSync( path.join( runDir, 'log.jsonl' ), 'utf8' )
		.split( '\n' )
		.filter( Boolean )
		.map( ( l ) => JSON.parse( l ) );
}

/** The parts of the video worth watching: each action, with a little before and after. */
function segments( runDir ) {
	const log = readLog( runDir );
	const raw = [];
	for ( const e of log ) {
		if ( e.cmd === 'open' ) {
			// The loaded page, not the loading.
			raw.push( [ Math.max( 0, e.t - 1.2 ), e.t + 1.5 ] );
		} else if ( e.cmd === 'end' ) {
			raw.push( [ Math.max( 0, e.t - 1.5 ), e.t ] );
		} else if ( e.step && e.at !== undefined ) {
			// The action and what it set off, then the settled result; the wait
			// for the page to settle in between is cut.
			raw.push( [ Math.max( 0, e.at - 0.4 ), Math.min( e.t, e.at + 2.5 ) ] );
			raw.push( [ Math.max( 0, e.t - 0.5 ), e.t + 0.7 ] );
		}
	}
	raw.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
	const merged = [];
	for ( const s of raw ) {
		const last = merged[ merged.length - 1 ];
		if ( last && s[ 0 ] <= last[ 1 ] ) {
			last[ 1 ] = Math.max( last[ 1 ], s[ 1 ] );
		} else {
			merged.push( [ ...s ] );
		}
	}
	return merged;
}

/**
 * Where the pointer goes, from the log: moves (glide from the last point to
 * x,y, arriving at time `to`) and presses (time ranges). The browser moves the
 * mouse right after an action starts and clicks 120 ms later, so the glide
 * arrives at the action's start and the press follows.
 */
function pointer( runDir ) {
	const moves = [];
	const presses = [];
	for ( const e of readLog( runDir ) ) {
		if ( ! e.step || e.at === undefined || ! Array.isArray( e.args ) ) {
			continue;
		}
		const [ x, y, x2, y2 ] = e.args.map( Number );
		if ( [ 'click', 'dblclick', 'tripleclick', 'rightclick', 'hover', 'scroll' ].includes( e.cmd ) ) {
			moves.push( { x, y, to: e.at } );
			if ( e.cmd !== 'hover' && e.cmd !== 'scroll' ) {
				presses.push( [ e.at + 0.1, e.at + ( { dblclick: 0.45, tripleclick: 0.6 }[ e.cmd ] || 0.28 ) ] );
			}
		} else if ( e.cmd === 'drag' ) {
			// Matches the browser's hand-like drag: press at +0.3 s, arrive at about +1.4 s, let go at +1.9 s.
			moves.push( { x, y, to: e.at + 0.15 } );
			moves.push( { x: x2, y: y2, to: e.at + 1.4 } );
			presses.push( [ e.at + 0.3, e.at + 1.9 ] );
		}
	}
	return { moves, presses };
}

/** An ffmpeg expression for one coordinate: a flat sum of eased glides. */
function glide( moves, axis, start, offset ) {
	const GLIDE = 0.35;
	let expr = String( start - offset );
	let prev = start;
	for ( const m of moves ) {
		const d = m[ axis ] - prev;
		prev = m[ axis ];
		if ( ! d ) {
			continue;
		}
		const u = `clip((t-${ ( m.to - GLIDE ).toFixed( 3 ) })/${ GLIDE },0,1)`;
		expr += `+(${ d })*${ u }*${ u }*(3-2*${ u })`;
	}
	return expr;
}

/** Seconds of video a run keeps before speeding up. */
const kept = ( runDir ) => segments( runDir ).reduce( ( n, [ a, b ] ) => n + b - a, 0 );

/** One speed for a clip or a pair: 1.5×, faster only to bring a long run near a minute. */
function speedFor( ...runDirs ) {
	if ( args.speed ) {
		return Number( args.speed );
	}
	const longest = Math.max( ...runDirs.map( kept ) );
	return Math.round( Math.min( MAX_SPEED, Math.max( SPEED, longest / TARGET_SECONDS ) ) * 10 ) / 10;
}

async function clip( runDir, out, w = width, speed = speedFor( runDir ) ) {
	const video = path.join( runDir, 'video.webm' );
	if ( ! fs.existsSync( video ) ) {
		die( `${ runDir } has no video yet (has the run ended?)` );
	}
	const keep = segments( runDir )
		.map( ( [ a, b ] ) => `between(t,${ a.toFixed( 2 ) },${ b.toFixed( 2 ) })` )
		.join( '+' );
	// The pointer is painted afterwards, so the screenshots the agent sees stay clean.
	// Sprites are 120 px at 2x with the arrow's tip at (40, 40): 60 px and (20, 20) here.
	const { moves, presses } = pointer( runDir );
	const X = glide( moves, 'x', moves[ 0 ]?.x ?? 640, 20 );
	const Y = glide( moves, 'y', moves[ 0 ]?.y ?? 400, 20 );
	const pressed = presses.length ? presses.map( ( [ a, b ] ) => `between(t,${ a.toFixed( 2 ) },${ b.toFixed( 2 ) })` ).join( '+' ) : '0';
	const graph = [
		`[0:v]fps=25[v0]`,
		`[1:v]scale=60:60,format=rgba[c]`,
		`[2:v]scale=60:60,format=rgba[cp]`,
		`[v0][c]overlay=x='${ X }':y='${ Y }':enable='not(${ pressed })':shortest=1[v1]`,
		`[v1][cp]overlay=x='${ X }':y='${ Y }':enable='${ pressed }':shortest=1[v2]`,
		`[v2]select='${ keep }',setpts=N/FRAME_RATE/TB/${ speed },fps=25,scale=${ w }:-2[out]`,
	].join( ';' );
	await run( 'ffmpeg', [
		'-y', '-loglevel', 'error', '-i', video,
		'-loop', '1', '-i', path.join( ENGINE, 'assets', 'cursor.png' ),
		'-loop', '1', '-i', path.join( ENGINE, 'assets', 'cursor-pressed.png' ),
		'-filter_complex', graph, '-map', '[out]',
		'-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
		out,
	] );
	return out;
}

async function duration( file ) {
	const out = await run( 'ffprobe', [ '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file ] );
	return Number( out.trim() );
}

/** Renders a label strip as a PNG; this ffmpeg has no drawtext. */
async function labels( texts, w, dir ) {
	const browser = await chromium.launch();
	const page = await browser.newPage( { viewport: { width: w, height: 44 } } );
	const files = [];
	for ( const [ i, text ] of texts.entries() ) {
		await page.setContent(
			`<body style="margin:0;height:44px;display:flex;align-items:center;justify-content:center;background:#1e1e1e;color:#fff;font:600 18px -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">${ text.replace( /</g, '&lt;' ) }</body>`
		);
		const file = path.join( dir, `label-${ i }.png` );
		await page.screenshot( { path: file } );
		files.push( file );
	}
	await browser.close();
	return files;
}

async function pair( runA, runB, out ) {
	const tmp = fs.mkdtempSync( path.join( os.tmpdir(), 'emulated-testing-' ) );
	const half = Number( args.width || 800 );
	// Both sides at one speed, so their lengths can be compared by eye.
	const speed = speedFor( runA, runB );
	const [ a, b ] = await Promise.all( [
		clip( runA, path.join( tmp, 'a.mp4' ), half, speed ),
		clip( runB, path.join( tmp, 'b.mp4' ), half, speed ),
	] );
	const [ da, db ] = await Promise.all( [ duration( a ), duration( b ) ] );
	const longest = Math.max( da, db );
	const suffix = speed > SPEED ? ` · ${ speed }× speed` : '';
	const [ la, lb ] = await labels( String( args.labels || 'Trunk|This PR' ).split( '|' ).map( ( l ) => l + suffix ), half, tmp );
	await run( 'ffmpeg', [
		'-y', '-loglevel', 'error',
		'-i', a, '-i', b, '-loop', '1', '-i', la, '-loop', '1', '-i', lb,
		'-filter_complex',
		[
			`[0]tpad=stop_mode=clone:stop_duration=${ ( longest - da + 0.5 ).toFixed( 2 ) }[a0]`,
			`[1]tpad=stop_mode=clone:stop_duration=${ ( longest - db + 0.5 ).toFixed( 2 ) }[b0]`,
			`[2][a0]vstack=shortest=1[a1]`,
			`[3][b0]vstack=shortest=1[b1]`,
			`[a1]pad=iw+8:ih:0:0:color=white[a2]`,
			`[a2][b1]hstack=shortest=1[v]`,
		].join( ';' ),
		'-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
		out,
	] );
	fs.rmSync( tmp, { recursive: true, force: true } );
	return out;
}

const out = path.resolve( args.out || die( '--out is required' ) );
fs.mkdirSync( path.dirname( out ), { recursive: true } );
if ( command === 'clip' && runs[ 0 ] ) {
	await clip( path.resolve( runs[ 0 ] ), out );
} else if ( command === 'pair' && runs.length === 2 ) {
	await pair( path.resolve( runs[ 0 ] ), path.resolve( runs[ 1 ] ), out );
} else {
	die( 'usage: clips.mjs clip <run> --out f.mp4 | pair <runA> <runB> --out f.mp4' );
}
const mb = fs.statSync( out ).size / 1e6;
console.log( `${ out } (${ mb.toFixed( 1 ) } MB, ${ ( await duration( out ) ).toFixed( 1 ) } s)${ mb > 10 ? ' — over GitHub\'s 10 MB limit; try --width 720' : '' }` );
