#!/usr/bin/env node
/**
 * The browser behind one blind run. Started by act.mjs; not run by hand.
 *
 * Holds a headless Chromium for one run folder, records its video, and takes
 * actions from act.mjs over a local HTTP port. It only ever hands back
 * screenshots: the agent doing the run sees the page the way a person does,
 * never its markup.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { readJson, writeJson } from './lib/common.mjs';
import { reached, settle as settlePage, watchNetwork } from './lib/page.mjs';

const runDir = path.resolve( process.argv[ 2 ] );
const cfg = readJson( path.join( runDir, 'run.json' ) );
const viewport = cfg.viewport || { width: 1280, height: 800 };
const maxSteps = cfg.maxSteps || 30;
// What the engine watches for without the runner knowing: kept outside the run folder.
const probe = cfg.probe ? readJson( cfg.probe, {} ) : {};
const shotsDir = path.join( runDir, 'shots' );
const logFile = path.join( runDir, 'log.jsonl' );
fs.mkdirSync( shotsDir, { recursive: true } );

const browser = await chromium.launch( { headless: true } );
const context = await browser.newContext( {
	viewport,
	deviceScaleFactor: 1,
	recordVideo: { dir: path.join( runDir, 'video-tmp' ), size: viewport },
} );

// A native <select> opens its list outside the page, so screenshots never show
// it. Draw the list in the page instead, where a person would see it.
await context.addInitScript( () => {
	let open = null;
	const close = () => {
		open?.remove();
		open = null;
	};
	document.addEventListener(
		'mousedown',
		( e ) => {
			if ( open && open.contains( e.target ) ) {
				return;
			}
			close();
			const select = e.target.closest && e.target.closest( 'select' );
			if ( ! select || select.multiple || select.disabled || select.size > 1 ) {
				return;
			}
			e.preventDefault();
			select.focus();
			const r = select.getBoundingClientRect();
			const list = document.createElement( 'div' );
			list.setAttribute( 'data-emulated-select', '' );
			const below = window.innerHeight - r.bottom;
			list.style.cssText = `position:fixed;left:${ r.left }px;min-width:${ r.width }px;max-height:${ Math.max( 160, Math.min( 360, below - 8 ) ) }px;top:${ r.bottom + 2 }px;overflow:auto;background:#fff;color:#1e1e1e;border:1px solid #8c8f94;border-radius:4px;box-shadow:0 6px 18px rgba(0,0,0,.18);z-index:2147483646;font:14px/1.2 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:4px 0;`;
			for ( const opt of select.options ) {
				const item = document.createElement( 'div' );
				item.textContent = opt.textContent;
				item.style.cssText = `padding:6px 12px;white-space:nowrap;cursor:default;${ opt.disabled ? 'color:#a7aaad;' : '' }${ opt.selected ? 'background:#2271b1;color:#fff;' : '' }`;
				item.addEventListener( 'mousedown', ( ev ) => {
					ev.preventDefault();
					ev.stopPropagation();
					if ( opt.disabled ) {
						return;
					}
					select.value = opt.value;
					select.dispatchEvent( new Event( 'input', { bubbles: true } ) );
					select.dispatchEvent( new Event( 'change', { bubbles: true } ) );
					close();
				} );
				list.appendChild( item );
			}
			document.documentElement.appendChild( list );
			open = list;
		},
		true
	);
	document.addEventListener( 'keydown', ( e ) => e.key === 'Escape' && close(), true );
	window.addEventListener( 'scroll', close, true );
} );

// Keep everything in one tab, so the run is one video a person can follow.
await context.addInitScript( () => {
	window.open = ( url ) => {
		if ( url ) {
			window.location.href = url;
		}
		return window;
	};
	document.addEventListener(
		'click',
		( e ) => {
			const a = e.target.closest && e.target.closest( 'a[target]' );
			if ( a && a.target !== '_self' ) {
				a.target = '_self';
			}
		},
		true
	);
} );

const page = await context.newPage();
watchNetwork( page );
const t0 = Date.now();
let step = 0;
let shotCount = 0;
let ended = false;
let milestoneStep = null;

const log = ( entry ) =>
	fs.appendFileSync( logFile, JSON.stringify( { t: ( Date.now() - t0 ) / 1000, url: page.url(), ...entry } ) + '\n' );

/** Notes the first step after which the milestone holds. */
async function checkMilestone() {
	if ( ! probe.milestone || milestoneStep !== null ) {
		return;
	}
	if ( await reached( page, probe.milestone, cfg.hosted ? null : cfg.siteUrl ).catch( () => false ) ) {
		milestoneStep = step;
		log( { cmd: 'milestone', atStep: step } );
	}
}

async function shot() {
	shotCount++;
	const file = path.join( shotsDir, `${ String( shotCount ).padStart( 3, '0' ) }.png` );
	await page.screenshot( { path: file } );
	return file;
}

async function finish( status, reason ) {
	if ( ended ) {
		return;
	}
	ended = true;
	log( { cmd: 'end', status, reason } );
	const video = page.video();
	await context.close();
	await browser.close();
	if ( video ) {
		fs.renameSync( await video.path(), path.join( runDir, 'video.webm' ) );
		fs.rmSync( path.join( runDir, 'video-tmp' ), { recursive: true, force: true } );
	}
	writeJson( path.join( runDir, 'result.json' ), {
		status,
		reason: reason || '',
		steps: step,
		milestoneStep: probe.milestone ? milestoneStep : undefined,
		seconds: ( Date.now() - t0 ) / 1000,
	} );
}

const counts = new Set( [ 'click', 'dblclick', 'tripleclick', 'rightclick', 'type', 'key', 'scroll', 'back', 'hover', 'drag' ] );

/**
 * `key` takes one key, a combination, or several in a row, and an optional
 * count: `key Enter`, `key Shift+Home`, `key Backspace 20`, `key Tab Tab Enter`.
 * One step, however many presses.
 */
function keyPresses( a ) {
	const words = a.join( ' ' ).replace( /\s*\+\s*/g, '+' ).split( /\s+/ ).filter( Boolean );
	let times = 1;
	if ( words.length > 1 && /^\d+$/.test( words[ words.length - 1 ] ) ) {
		times = Math.min( 100, Number( words.pop() ) );
	}
	if ( ! words.length ) {
		throw new Error( 'Say which key, for example: key Enter' );
	}
	return Array.from( { length: times }, () => words ).flat();
}

async function act( cmd, a ) {
	if ( ended ) {
		return { ok: false, message: 'This run has ended.' };
	}
	if ( counts.has( cmd ) ) {
		if ( step >= maxSteps ) {
			await finish( 'out-of-steps', 'Step budget used up' );
			return { ok: false, message: `Out of steps (${ maxSteps }). The run has ended.` };
		}
		step++;
	}
	const n = ( v ) => Number( v );
	const at = ( Date.now() - t0 ) / 1000;
	const before = [ 'click', 'dblclick', 'tripleclick', 'key', 'back' ].includes( cmd ) ? page.url() : null;
	let error = null;
	try {
		switch ( cmd ) {
			case 'open':
				await page.goto( cfg.siteUrl + ( cfg.start || '/wp-admin/' ) );
				break;
			case 'shot':
				break;
			case 'click':
			case 'dblclick':
			case 'tripleclick':
			case 'rightclick':
				await page.mouse.move( n( a[ 0 ] ), n( a[ 1 ] ), { steps: 4 } );
				await page.waitForTimeout( 120 );
				await page.mouse.click( n( a[ 0 ] ), n( a[ 1 ] ), {
					clickCount: { dblclick: 2, tripleclick: 3 }[ cmd ] || 1,
					button: cmd === 'rightclick' ? 'right' : 'left',
					delay: 30,
				} );
				break;
			case 'hover':
				await page.mouse.move( n( a[ 0 ] ), n( a[ 1 ] ), { steps: 6 } );
				break;
			case 'drag': {
				// Drag the way a hand does: press, nudge to start the drag, travel,
				// hover over the target, let go. HTML drag and drop (List View) ignores
				// a drag that jumps straight to its end. The nudge goes towards the
				// target, so dragging across a line of text stays on that line and
				// selects it.
				const [ x1, y1, x2, y2 ] = a.slice( 0, 4 ).map( n );
				const dist = Math.hypot( x2 - x1, y2 - y1 ) || 1;
				const nudge = Math.min( 6, dist );
				await page.mouse.move( x1, y1, { steps: 4 } );
				await page.waitForTimeout( 150 );
				await page.mouse.down();
				await page.waitForTimeout( 150 );
				await page.mouse.move( x1 + ( ( x2 - x1 ) * nudge ) / dist, y1 + ( ( y2 - y1 ) * nudge ) / dist, { steps: 3 } );
				await page.waitForTimeout( 200 );
				const hops = 24;
				for ( let i = 1; i <= hops; i++ ) {
					await page.mouse.move( x1 + ( ( x2 - x1 ) * i ) / hops, y1 + ( ( y2 - y1 ) * i ) / hops );
					await page.waitForTimeout( 25 );
				}
				await page.waitForTimeout( 400 );
				// One small move back onto the target, so the page sees the pointer
				// arrive there, ending exactly where the runner aimed.
				await page.mouse.move( x2 - ( x2 - x1 ) / dist, y2 - ( y2 - y1 ) / dist );
				await page.mouse.move( x2, y2 );
				await page.waitForTimeout( 150 );
				await page.mouse.up();
				break;
			}
			case 'type':
				await page.keyboard.type( a.join( ' ' ), { delay: 25 } );
				break;
			case 'key':
				for ( const k of keyPresses( a ) ) {
					await page.keyboard.press( k );
					await page.waitForTimeout( 30 );
				}
				break;
			case 'scroll':
				await page.mouse.move( n( a[ 0 ] ), n( a[ 1 ] ) );
				await page.mouse.wheel( 0, n( a[ 2 ] ) );
				break;
			case 'back':
				await page.goBack().catch( () => {} );
				break;
			case 'note':
				log( { cmd: 'note', note: a.join( ' ' ) } );
				return { ok: true, message: 'Noted.' };
			case 'end':
				await finish( a[ 0 ] || 'unknown', a.slice( 1 ).join( ' ' ) );
				return { ok: true, message: `Run ended: ${ a[ 0 ] }.` };
			default:
				return { ok: false, message: `Unknown command: ${ cmd }` };
		}
	} catch ( e ) {
		// The step still counts, as a fumble would; the runner sees what happened.
		error = e.message.split( '\n' )[ 0 ];
	}
	const settled = await settlePage( page, { before, opened: cmd === 'open', readyWhen: probe.readyWhen } );
	if ( cmd !== 'shot' ) {
		log( {
			cmd,
			args: a,
			step,
			at,
			...( error ? { error } : {} ),
			...( settled.stable ? {} : { unsettled: true } ),
			...( settled.ready === false ? { notReady: true } : {} ),
		} );
	}
	await checkMilestone();
	return {
		ok: true,
		error,
		step,
		maxSteps,
		url: page.url(),
		shot: await shot(),
	};
}

const server = http.createServer( ( req, res ) => {
	let body = '';
	req.on( 'data', ( d ) => ( body += d ) );
	req.on( 'end', async () => {
		let out;
		try {
			const { cmd, args } = JSON.parse( body || '{}' );
			out = await act( cmd, args || [] );
		} catch ( e ) {
			out = { ok: false, message: e.message.split( '\n' )[ 0 ] };
		}
		res.writeHead( 200, { 'content-type': 'application/json' } );
		res.end( JSON.stringify( out ) );
		if ( ended ) {
			server.close();
			setTimeout( () => process.exit( 0 ), 100 );
		}
	} );
} );

// An abandoned run ends itself after 20 idle minutes.
let idle = setTimeout( () => finish( 'abandoned', 'No action for 20 minutes' ).then( () => process.exit( 0 ) ), 20 * 60 * 1000 );
server.on( 'request', () => {
	clearTimeout( idle );
	idle = setTimeout( () => finish( 'abandoned', 'No action for 20 minutes' ).then( () => process.exit( 0 ) ), 20 * 60 * 1000 );
} );

server.listen( 0, '127.0.0.1', () => {
	writeJson( path.join( runDir, 'browser.json' ), { port: server.address().port, pid: process.pid } );
} );
