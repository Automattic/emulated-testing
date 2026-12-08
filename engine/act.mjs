#!/usr/bin/env node
/**
 * The only tool a blind run uses: act on the page, get a screenshot back.
 *
 *   act.mjs <run> open                  open the starting page
 *   act.mjs <run> click <x> <y>         also dblclick, tripleclick, rightclick, hover
 *   act.mjs <run> drag <x1> <y1> <x2> <y2>
 *   act.mjs <run> type <text…>
 *   act.mjs <run> key <Key> [times]     Enter, Shift+Home, Meta+z; `key Backspace 20` is one step
 *   act.mjs <run> scroll <x> <y> <dy>   dy > 0 scrolls down
 *   act.mjs <run> back                  the browser's back button
 *   act.mjs <run> shot                  look again, without acting (free)
 *   act.mjs <run> note <thought…>       think aloud (free)
 *   act.mjs <run> end <success|gave-up> <why…>
 *   act.mjs <run> answer <1-5> <answer…>   after the run, if it asked a question
 *
 * Coordinates are pixels in the 1280×800 screenshot.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ENGINE, die, readJson, sleep, writeJson } from './lib/common.mjs';

const [ runArg, cmd, ...rest ] = process.argv.slice( 2 );
if ( ! runArg || ! cmd ) {
	die( 'usage: act.mjs <run folder> <command> [args…]' );
}
const runDir = path.resolve( runArg );
const portFile = path.join( runDir, 'browser.json' );
const resultFile = path.join( runDir, 'result.json' );
const answerFile = path.join( runDir, 'answer.json' );
const cfg = readJson( path.join( runDir, 'run.json' ), {} );
const question = cfg.probe ? readJson( cfg.probe, {} ).debrief?.question : null;
const self = path.resolve( process.argv[ 1 ] );

/** The debrief, asked only once the run is over, so it can't steer the run. */
function ask() {
	if ( ! question || fs.existsSync( answerFile ) ) {
		return;
	}
	console.log( `
One last question. Answer as the person, from what you believe now; you can't look at the site again, and "I don't know" is a fine answer.

> ${ question }

Answer with: node ${ self } ${ runDir } answer <how sure you are, 1 to 5> <your answer>` );
}

if ( cmd === 'answer' ) {
	if ( ! fs.existsSync( resultFile ) ) {
		die( 'Answer after the run has ended.' );
	}
	if ( ! question ) {
		die( 'This run has no question to answer.' );
	}
	if ( fs.existsSync( answerFile ) ) {
		die( 'Already answered.' );
	}
	const [ sure, ...words ] = rest;
	if ( ! /^[1-5]$/.test( sure || '' ) || ! words.length ) {
		die( 'usage: answer <how sure you are, 1 to 5> <your answer>' );
	}
	writeJson( answerFile, { question, answer: words.join( ' ' ), confidence: Number( sure ) } );
	console.log( 'Thanks, answer saved.' );
	process.exit( 0 );
}

if ( fs.existsSync( resultFile ) ) {
	die( 'This run has already ended.' );
}

if ( cmd === 'open' && ! fs.existsSync( portFile ) ) {
	const child = spawn( process.execPath, [ path.join( ENGINE, 'browser.mjs' ), runDir ], {
		detached: true,
		stdio: [ 'ignore', fs.openSync( path.join( runDir, 'browser.log' ), 'a' ), fs.openSync( path.join( runDir, 'browser.log' ), 'a' ) ],
	} );
	child.unref();
	for ( let i = 0; i < 100 && ! fs.existsSync( portFile ); i++ ) {
		await sleep( 200 );
	}
}
if ( ! fs.existsSync( portFile ) ) {
	die( 'The browser is not running. Start with: act.mjs <run> open' );
}
const { port } = readJson( portFile );
const res = await fetch( `http://127.0.0.1:${ port }/`, {
	method: 'POST',
	body: JSON.stringify( { cmd, args: rest } ),
} ).catch( () => die( 'The browser stopped responding.' ) );
const out = await res.json();
if ( ! out.ok ) {
	console.log( out.message );
	if ( out.message?.startsWith( 'Out of steps' ) ) {
		ask();
		process.exit( 0 );
	}
	process.exit( 1 );
}
if ( out.shot ) {
	if ( out.error ) {
		console.log( `That didn't work: ${ out.error }` );
	}
	console.log( `step ${ out.step }/${ out.maxSteps } · ${ out.url }\nscreenshot: ${ out.shot }` );
} else {
	console.log( out.message );
	if ( cmd === 'end' ) {
		ask();
	}
}
