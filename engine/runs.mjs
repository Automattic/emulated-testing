#!/usr/bin/env node
/**
 * Plans, starts, stops and sums up the blind runs of one test.
 *
 *   runs.mjs new     --root <dir> --plan <plan.json>
 *       Makes one folder per run, shuffled and numbered r01, r02… so a run's
 *       name says nothing about its scenario or side. The key stays in
 *       <root>/key.json, which runners never read.
 *   runs.mjs up      --root <dir> [--runs r01,r02]   (default: all not yet started)
 *       Starts a fresh site for each run and points its run.json at it.
 *   runs.mjs preflight --root <dir>
 *       Opens each scenario's start screen on one run site per side and puts
 *       them side by side in <root>/preflight/, to look at before any runner starts.
 *   runs.mjs wait    --root <dir> [--timeout 1800]
 *       Waits until every run has ended (or the timeout, in seconds), then lists them.
 *   runs.mjs down    --root <dir> [--runs …]         (default: all ended)
 *       Runs each scenario's check against its site, saves the state, stops it.
 *   runs.mjs summary --root <dir>
 *       Writes summary.json and prints a table per scenario and side. Debrief
 *       answers scored "judge" are listed for you to judge in <root>/judged.json:
 *       { "r03": true, "r07": false }.
 *   runs.mjs clips   --root <dir>
 *       Makes one side-by-side clip per scenario from the most telling pair.
 *
 * plan.json:
 * {
 *   "sides": {
 *     "A": { "label": "Trunk",   "gutenberg": "/path/to/trunk-build", "experiments": [] },
 *     "B": { "label": "This PR", "gutenberg": "/path/to/branch",      "experiments": [] }
 *   },
 *   (a side may instead be a hosted prototype: { "label": "Prototype", "url": "https://…", "start": "/" };
 *    its runs have no site data, so their scenarios are judged by the emulated user's word and the clip)
 *   "repeats": 2,
 *   "maxSteps": 30,
 *   "readyWhen": { "selector": "…" } or { "text": "…" },   (optional: what shows once the app has loaded)
 *   "scenarios": [
 *     { "id": "homepage", "title": "Set a page as the homepage", "source": "issue",
 *       "persona": "…", "task": "…", "start": "/wp-admin/",
 *       "setup": "<?php … make the content this scenario needs; may return array( 'start' => '/wp-admin/…' );",
 *       "setupAs": "jonas",   (optional: the login setup runs as; default: an administrator)
 *       "check": "<?php return array( 'pass' => get_option( 'show_on_front' ) === 'page' );",
 *       "milestone": { "url": "options-reading", "text": "Your homepage displays" },
 *           (optional, unseen by the runner: the "got to the right place" moment, checked
 *            after every step; any of url (a regular expression), text, selector, check (PHP))
 *       "debrief": { "question": "Which page do visitors see first now?",
 *                    "answers": [ "Visit the showroom" ], "match": "contains" }
 *           (optional, asked after the run ends; match is exact, contains or judge;
 *            for judge, "note" says what a right answer says) }
 *   ]
 * }
 */
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, ENGINE, die, parseArgs, readJson, run, writeJson } from './lib/common.mjs';
import { settle, watchNetwork } from './lib/page.mjs';

const args = parseArgs( process.argv.slice( 2 ) );
const command = args._[ 0 ];
const root = path.resolve( args.root || die( '--root is required' ) );
const keyFile = path.join( root, 'key.json' );
// Sites are whole WordPress copies: keep them out of the repository the report lives in.
const sitesRoot = () => readJson( keyFile ).sites;

function brief( scenario, maxSteps ) {
	return `# Your task

You are using a WordPress site, as this person:

> ${ scenario.persona }

What you want to do:

> ${ scenario.task }

You have up to ${ maxSteps } actions. You can stop sooner: when you think it's done, or when you would give up in real life.
`;
}

function shuffle( list ) {
	const a = [ ...list ];
	for ( let i = a.length - 1; i > 0; i-- ) {
		const j = Math.floor( Math.random() * ( i + 1 ) );
		[ a[ i ], a[ j ] ] = [ a[ j ], a[ i ] ];
	}
	return a;
}

function selected( key, filter ) {
	const ids = args.runs ? String( args.runs ).split( ',' ) : Object.keys( key.runs );
	return ids.filter( ( id ) => key.runs[ id ] && filter( id ) );
}

function create() {
	const plan = readJson( path.resolve( args.plan || die( '--plan is required' ) ) );
	const repeats = plan.repeats || 2;
	const maxSteps = plan.maxSteps || 30;
	const jobs = [];
	for ( const scenario of plan.scenarios ) {
		for ( const side of Object.keys( plan.sides ) ) {
			for ( let n = 1; n <= repeats; n++ ) {
				jobs.push( { scenario: scenario.id, side, n } );
			}
		}
	}
	const key = { plan, sites: path.resolve( args.sites || path.join( CACHE, 'sites', path.basename( root ) ) ), runs: {} };
	shuffle( jobs ).forEach( ( job, i ) => {
		const id = `r${ String( i + 1 ).padStart( 2, '0' ) }`;
		const scenario = plan.scenarios.find( ( s ) => s.id === job.scenario );
		key.runs[ id ] = job;
		const dir = path.join( root, 'runs', id );
		fs.mkdirSync( dir, { recursive: true } );
		// What the engine watches for, out of the runner's sight: the milestone,
		// the debrief question (never its answers), and when the app is ready.
		const probe = path.join( key.sites, id, 'probe.json' );
		fs.mkdirSync( path.dirname( probe ), { recursive: true } );
		writeJson( probe, {
			milestone: scenario.milestone ? { ...scenario.milestone, check: scenario.milestone.check ? `${ scenario.id }-milestone` : undefined } : undefined,
			debrief: scenario.debrief ? { question: scenario.debrief.question } : undefined,
			readyWhen: scenario.readyWhen || plan.readyWhen,
		} );
		writeJson( path.join( dir, 'run.json' ), { siteUrl: null, start: scenario.start || '/wp-admin/', maxSteps: scenario.maxSteps || maxSteps, probe } );
		fs.writeFileSync( path.join( dir, 'brief.md' ), brief( scenario, scenario.maxSteps || maxSteps ) );
	} );
	writeJson( keyFile, key );
	console.log( `${ jobs.length } runs in ${ path.join( root, 'runs' ) }` );
}

function startSite( id, side, plan ) {
	const siteDir = path.join( sitesRoot(), id );
	const cli = [ path.join( ENGINE, 'site.mjs' ), 'start', '--run', siteDir, '--gutenberg', side.gutenberg || 'none' ];
	if ( side.experiments?.length ) {
		cli.push( '--experiments', side.experiments.join( ',' ) );
	}
	if ( plan.wp ) {
		cli.push( '--wp', plan.wp );
	}
	return run( process.execPath, cli ).then( ( out ) => JSON.parse( out.trim().split( '\n' ).pop() ) );
}

async function up() {
	const key = readJson( keyFile );
	const ids = selected( key, ( id ) => ! fs.existsSync( path.join( sitesRoot(), id, 'site.json' ) ) );
	// Sites start one at a time so they don't race for ports.
	for ( const id of ids ) {
		const job = key.runs[ id ];
		const scenario = key.plan.scenarios.find( ( s ) => s.id === job.scenario );
		const side = key.plan.sides[ job.side ];
		if ( side.url ) {
			// A hosted prototype: nothing to start, and no site data to check.
			writeJson( path.join( sitesRoot(), id, 'site.json' ), { url: side.url.replace( /\/$/, '' ), hosted: true } );
			const runFile = path.join( root, 'runs', id, 'run.json' );
			writeJson( runFile, { ...readJson( runFile ), siteUrl: side.url.replace( /\/$/, '' ), start: side.start ?? '/', hosted: true } );
			console.log( `${ id } ready (hosted)` );
			continue;
		}
		const info = await startSite( id, side, key.plan );
		const checks = path.join( sitesRoot(), id, 'wordpress', 'wp-content', 'emulated-testing-checks' );
		if ( scenario.check ) {
			fs.writeFileSync( path.join( checks, `${ scenario.id }.php` ), scenario.check );
		}
		if ( scenario.milestone?.check ) {
			fs.writeFileSync( path.join( checks, `${ scenario.id }-milestone.php` ), scenario.milestone.check );
		}
		const runFile = path.join( root, 'runs', id, 'run.json' );
		const runCfg = { ...readJson( runFile ), siteUrl: info.url };
		if ( scenario.setup ) {
			// Scenario content, made on this run's site before the run starts. It may
			// return array( 'start' => '/wp-admin/post.php?post=12&action=edit' ).
			fs.writeFileSync( path.join( checks, `${ scenario.id }-setup.php` ), scenario.setup );
			const out = await run( process.execPath, [
				path.join( ENGINE, 'site.mjs' ), 'state', '--run', path.join( sitesRoot(), id ), '--check', `${ scenario.id }-setup`,
				...( scenario.setupAs ? [ '--as', scenario.setupAs ] : [] ),
			] );
			const result = JSON.parse( out );
			if ( result.code || result.error ) {
				throw new Error( `Setup for ${ scenario.id } failed on ${ id }: ${ result.message || result.code || result.error }` );
			}
			if ( result.start ) {
				runCfg.start = result.start;
			}
		}
		writeJson( runFile, runCfg );
		console.log( `${ id } ready` );
	}
}

/** One start screen per scenario and side, side by side, before any runner starts. */
async function preflight() {
	const { chromium } = await import( 'playwright' );
	const key = readJson( keyFile );
	const sides = Object.keys( key.plan.sides );
	const outDir = path.join( root, 'preflight' );
	fs.mkdirSync( outDir, { recursive: true } );
	const browser = await chromium.launch();
	for ( const scenario of key.plan.scenarios ) {
		const shots = [];
		for ( const side of sides ) {
			const id = Object.keys( key.runs ).find( ( r ) => key.runs[ r ].scenario === scenario.id && key.runs[ r ].side === side );
			const cfg = readJson( path.join( root, 'runs', id, 'run.json' ) );
			if ( ! cfg.siteUrl ) {
				die( `${ id } has no site yet; run up first` );
			}
			const probe = readJson( cfg.probe, {} );
			const context = await browser.newContext( { viewport: { width: 1280, height: 800 } } );
			const page = await context.newPage();
			watchNetwork( page );
			await page.goto( cfg.siteUrl + ( cfg.start || '/wp-admin/' ) ).catch( () => {} );
			const settled = await settle( page, { opened: true, readyWhen: probe.readyWhen } );
			shots.push( {
				label: `${ key.plan.sides[ side ].label } (${ id })${ settled.stable ? '' : ' — still changing' }${ settled.ready === false ? ' — readyWhen never showed' : '' }`,
				data: ( await page.screenshot() ).toString( 'base64' ),
			} );
			await context.close();
		}
		const page = await browser.newPage( { viewport: { width: 1300, height: 460 } } );
		await page.setContent(
			`<body style="margin:0;padding:10px;display:flex;gap:10px;background:#1e1e1e;font:600 14px -apple-system,sans-serif;color:#fff">${ shots
				.map( ( s ) => `<figure style="margin:0;width:640px"><figcaption style="padding:0 0 6px">${ s.label.replace( /</g, '&lt;' ) }</figcaption><img style="width:640px;display:block" src="data:image/png;base64,${ s.data }"></figure>` )
				.join( '' ) }</body>`
		);
		const file = path.join( outDir, `${ scenario.id }.png` );
		await page.screenshot( { path: file, fullPage: true } );
		await page.close();
		console.log( file );
	}
	await browser.close();
}

/** Waits for every run to end, so the orchestrator gets one report, not twelve. */
async function wait() {
	const key = readJson( keyFile );
	const ids = Object.keys( key.runs );
	const end = Date.now() + Number( args.timeout || 1800 ) * 1000;
	const done = ( id ) => fs.existsSync( path.join( root, 'runs', id, 'result.json' ) );
	while ( ids.some( ( id ) => ! done( id ) ) && Date.now() < end ) {
		await new Promise( ( r ) => setTimeout( r, 5000 ) );
	}
	for ( const id of ids ) {
		const result = readJson( path.join( root, 'runs', id, 'result.json' ), null );
		const answered = fs.existsSync( path.join( root, 'runs', id, 'answer.json' ) ) ? ' · answered' : '';
		console.log( result ? `${ id } ${ result.status } · ${ result.steps } steps${ answered }` : `${ id } still running` );
	}
}

async function down() {
	const key = readJson( keyFile );
	const ids = selected( key, ( id ) => fs.existsSync( path.join( sitesRoot(), id, 'site.json' ) ) && ! fs.existsSync( path.join( root, 'results', `${ id }.json` ) ) );
	for ( const id of ids ) {
		const runDir = path.join( root, 'runs', id );
		if ( ! args.force && ! fs.existsSync( path.join( runDir, 'result.json' ) ) ) {
			console.log( `${ id } still running; skipped` );
			continue;
		}
		const job = key.runs[ id ];
		const scenario = key.plan.scenarios.find( ( s ) => s.id === job.scenario );
		const siteDir = path.join( sitesRoot(), id );
		if ( readJson( path.join( siteDir, 'site.json' ), {} ).hosted ) {
			writeJson( path.join( root, 'results', `${ id }.json` ), { id, ...job, check: null, state: null } );
			console.log( `${ id } done (hosted, no check)` );
			continue;
		}
		const site = ( ...a ) => run( process.execPath, [ path.join( ENGINE, 'site.mjs' ), ...a, '--run', siteDir ] );
		let check = null;
		if ( scenario.check ) {
			check = await site( 'state', '--check', scenario.id ).then( JSON.parse ).catch( ( e ) => ( { pass: null, error: e.message } ) );
		}
		const state = await site( 'state' ).then( JSON.parse ).catch( () => null );
		await site( 'stop' ).catch( () => {} );
		writeJson( path.join( root, 'results', `${ id }.json` ), { id, ...job, check, state } );
		console.log( `${ id } down${ check ? ` · check ${ check.pass ? 'passed' : 'failed' }` : '' }` );
	}
}

function readLog( id ) {
	const file = path.join( root, 'runs', id, 'log.jsonl' );
	return fs.existsSync( file ) ? fs.readFileSync( file, 'utf8' ).split( '\n' ).filter( Boolean ).map( ( l ) => JSON.parse( l ) ) : [];
}

/** Lostness (Smith, 1996): 0 is a straight line to the goal, above ~0.4 people feel lost. */
function lostness( urls, shortest ) {
	const N = new Set( urls ).size;
	const S = urls.length;
	const R = shortest;
	if ( ! S || ! R || ! N ) {
		return null;
	}
	return Math.sqrt( ( N / S - 1 ) ** 2 + ( R / N - 1 ) ** 2 );
}

// Rough pointers to which notes to read, not measures: words people use when
// unsure, and notes that name what told them it worked.
const DOUBT = /\b(not sure|unsure|unclear|vague|confus\w*|no idea|don'?t know|guess\w*|hesitat\w*|wonder\w*|assum\w*|hopefully|i think|seems?|maybe|odd|strange)\b/i;
const CONFIRM = /\b(confirm\w*|banner|notice|message|snackbar|toast|says|said|shows|showed|updated|saved|published)\b/i;

const normal = ( text ) => String( text ).toLowerCase().replace( /[^\p{L}\p{N}]+/gu, ' ' ).trim();

/** Scores a debrief answer: true, false, or null while it waits to be judged. */
function score( answer, debrief, judged ) {
	const match = debrief.match || 'contains';
	if ( match === 'judge' || ! debrief.answers?.length ) {
		return typeof judged === 'boolean' ? judged : null;
	}
	const said = normal( answer );
	return debrief.answers.some( ( a ) => ( match === 'exact' ? said === normal( a ) : said.includes( normal( a ) ) ) );
}

function metrics( id, scenario, judged ) {
	const log = readLog( id );
	const result = readJson( path.join( root, 'runs', id, 'result.json' ), {} );
	const checked = readJson( path.join( root, 'results', `${ id }.json` ), {} );
	const answer = readJson( path.join( root, 'runs', id, 'answer.json' ), null );
	const urls = log.filter( ( e ) => e.step !== undefined ).map( ( e ) => e.url.replace( /^https?:\/\/[^/]+/, '' ) );
	let backtracks = 0;
	urls.forEach( ( u, i ) => {
		if ( i > 1 && u !== urls[ i - 1 ] && urls.slice( 0, i - 1 ).includes( u ) ) {
			backtracks++;
		}
	} );
	const pass = checked.check ? checked.check.pass : result.status === 'success';
	const notes = log.filter( ( e ) => e.cmd === 'note' ).map( ( e ) => ( { t: e.t, url: e.url, note: e.note } ) );
	const milestoneStep = scenario.milestone ? result.milestoneStep ?? log.find( ( e ) => e.cmd === 'milestone' )?.atStep ?? null : undefined;
	return {
		id,
		status: result.status || 'not run',
		claimed: result.status === 'success',
		pass: pass === null || pass === undefined ? null : Boolean( pass ),
		falseSuccess: result.status === 'success' && checked.check && checked.check.pass === false,
		outOfSteps: result.status === 'out-of-steps',
		steps: result.steps ?? null,
		seconds: result.seconds ?? null,
		milestone: scenario.milestone
			? {
					reached: milestoneStep !== null,
					stepsTo: milestoneStep,
					stepsAfter: milestoneStep !== null && result.steps !== undefined ? result.steps - milestoneStep : null,
			  }
			: null,
		debrief: scenario.debrief
			? {
					answer: answer?.answer ?? null,
					confidence: answer?.confidence ?? null,
					correct: answer ? score( answer.answer, scenario.debrief, judged[ id ] ) : null,
			  }
			: null,
		screens: new Set( urls ).size,
		backtracks,
		lostness: scenario.shortestScreens ? lostness( urls, scenario.shortestScreens ) : null,
		errors: log.filter( ( e ) => e.error ).map( ( e ) => ( { step: e.step, cmd: e.cmd, error: e.error } ) ),
		unsettled: log.filter( ( e ) => e.unsettled ).length,
		doubts: notes.filter( ( n ) => DOUBT.test( n.note ) ).length,
		confirmations: notes.filter( ( n ) => CONFIRM.test( n.note ) ).length,
		notes,
		reason: result.reason || '',
	};
}

const median = ( xs ) => {
	const v = xs.filter( ( x ) => typeof x === 'number' ).sort( ( a, b ) => a - b );
	return v.length ? ( v.length % 2 ? v[ ( v.length - 1 ) / 2 ] : ( v[ v.length / 2 - 1 ] + v[ v.length / 2 ] ) / 2 ) : null;
};
const mean = ( xs ) => {
	const v = xs.filter( ( x ) => typeof x === 'number' );
	return v.length ? Math.round( ( v.reduce( ( a, b ) => a + b, 0 ) / v.length ) * 10 ) / 10 : null;
};

function sideSummary( label, runs, scenario ) {
	const ran = runs.filter( ( r ) => r.status !== 'not run' );
	const out = {
		label,
		runs,
		passed: runs.filter( ( r ) => r.pass ).length,
		total: runs.length,
		gaveUp: runs.filter( ( r ) => r.status === 'gave-up' ).length,
		outOfSteps: runs.filter( ( r ) => r.outOfSteps ).length,
		outOfStepsAfterMilestone: runs.filter( ( r ) => r.outOfSteps && r.milestone?.reached ).length,
		medianSteps: median( runs.filter( ( r ) => r.pass ).map( ( r ) => r.steps ) ),
		medianBacktracks: median( runs.map( ( r ) => r.backtracks ) ),
		falseSuccesses: runs.filter( ( r ) => r.falseSuccess ).length,
		doubts: ran.reduce( ( n, r ) => n + r.doubts, 0 ),
		confirmations: ran.reduce( ( n, r ) => n + r.confirmations, 0 ),
	};
	if ( scenario.milestone ) {
		const hit = runs.filter( ( r ) => r.milestone?.reached );
		out.milestone = {
			reached: hit.length,
			medianStepsTo: median( hit.map( ( r ) => r.milestone.stepsTo ) ),
			medianStepsAfter: median( hit.filter( ( r ) => r.pass ).map( ( r ) => r.milestone.stepsAfter ) ),
		};
	}
	if ( scenario.debrief ) {
		const answered = runs.filter( ( r ) => r.debrief?.answer !== null && r.debrief?.answer !== undefined );
		out.debrief = {
			answered: answered.length,
			correct: answered.filter( ( r ) => r.debrief.correct === true ).length,
			toJudge: answered.filter( ( r ) => r.debrief.correct === null ).length,
			meanConfidence: mean( answered.map( ( r ) => r.debrief.confidence ) ),
		};
	}
	return out;
}

/** A scenario where every side finished every run, or none did, can't tell the sides apart. */
function undifferentiated( row ) {
	const sides = Object.values( row.sides );
	if ( sides.some( ( s ) => ! s.total ) ) {
		return null;
	}
	if ( sides.every( ( s ) => s.passed === s.total ) ) {
		return 'both sides at 100%: this scenario can\'t tell them apart on finishing';
	}
	if ( sides.every( ( s ) => s.passed === 0 ) ) {
		return 'both sides at 0%: this scenario can\'t tell them apart on finishing';
	}
	return null;
}

function cell( r ) {
	const parts = [ `${ r.passed }/${ r.total } done` ];
	if ( r.medianSteps !== null ) {
		parts.push( `${ r.medianSteps } steps` );
	}
	if ( r.milestone ) {
		parts.push( `milestone ${ r.milestone.reached }/${ r.total }${ r.milestone.medianStepsTo !== null ? ` in ${ r.milestone.medianStepsTo }` : '' }${ r.milestone.medianStepsAfter !== null ? `, then ${ r.milestone.medianStepsAfter }` : '' }` );
	}
	if ( r.debrief ) {
		const pending = r.debrief.toJudge ? ` (${ r.debrief.toJudge } to judge)` : '';
		parts.push( `debrief ${ r.debrief.correct }/${ r.debrief.answered } right${ pending }${ r.debrief.meanConfidence !== null ? `, sure ${ r.debrief.meanConfidence }/5` : '' }` );
	}
	if ( r.outOfSteps ) {
		parts.push( `${ r.outOfSteps } out of steps${ r.outOfStepsAfterMilestone ? ` (${ r.outOfStepsAfterMilestone } after the milestone)` : '' }` );
	}
	if ( r.gaveUp ) {
		parts.push( `${ r.gaveUp } gave up` );
	}
	if ( r.falseSuccesses ) {
		parts.push( `${ r.falseSuccesses } said done but weren't` );
	}
	if ( r.medianBacktracks ) {
		parts.push( `${ r.medianBacktracks } back` );
	}
	return parts.join( ' · ' );
}

function summary() {
	const key = readJson( keyFile );
	const judged = readJson( path.join( root, 'judged.json' ), {} );
	const out = { plan: { sides: key.plan.sides, repeats: key.plan.repeats }, scenarios: [] };
	for ( const scenario of key.plan.scenarios ) {
		const row = { id: scenario.id, title: scenario.title, source: scenario.source || 'invented', sides: {} };
		for ( const side of Object.keys( key.plan.sides ) ) {
			const ids = Object.keys( key.runs ).filter( ( id ) => key.runs[ id ].scenario === scenario.id && key.runs[ id ].side === side );
			row.sides[ side ] = sideSummary( key.plan.sides[ side ].label, ids.map( ( id ) => metrics( id, scenario, judged ) ), scenario );
		}
		row.undifferentiated = undifferentiated( row );
		out.scenarios.push( row );
	}
	writeJson( path.join( root, 'summary.json' ), out );
	const sides = Object.keys( key.plan.sides );
	console.log( `| Scenario | ${ sides.map( ( s ) => key.plan.sides[ s ].label ).join( ' | ' ) } |` );
	console.log( `| --- | ${ sides.map( () => '---' ).join( ' | ' ) } |` );
	for ( const row of out.scenarios ) {
		console.log( `| ${ row.title } | ${ sides.map( ( s ) => cell( row.sides[ s ] ) ).join( ' | ' ) } |` );
	}
	const flags = [];
	for ( const row of out.scenarios ) {
		if ( row.undifferentiated ) {
			flags.push( `- ${ row.title }: ${ row.undifferentiated }.` );
		}
		const doubts = sides.map( ( s ) => `${ row.sides[ s ].label } ${ row.sides[ s ].doubts }` ).join( ', ' );
		if ( sides.some( ( s ) => row.sides[ s ].doubts ) ) {
			flags.push( `- ${ row.title }: notes that sound unsure (a pointer to read them, not a measure): ${ doubts }.` );
		}
		for ( const s of sides ) {
			for ( const r of row.sides[ s ].runs ) {
				if ( r.errors.length ) {
					flags.push( `- ${ r.id }: ${ r.errors.length === 1 ? 'an action' : `${ r.errors.length } actions` } didn't go through (a runner slip or a tool problem; worth a look): ${ r.errors.map( ( e ) => `step ${ e.step } ${ e.cmd }: ${ e.error }` ).join( '; ' ) }` );
				}
			}
		}
	}
	if ( flags.length ) {
		console.log( `\n${ flags.join( '\n' ) }` );
	}
	const pending = out.scenarios.flatMap( ( row ) =>
		sides.flatMap( ( s ) => row.sides[ s ].runs.filter( ( r ) => r.debrief?.answer && r.debrief.correct === null ).map( ( r ) => ( { row, r } ) ) )
	);
	if ( pending.length ) {
		console.log( `\nTo judge, in ${ path.join( root, 'judged.json' ) } as { "rNN": true|false }, then run summary again:` );
		for ( const { row, r } of pending ) {
			const d = key.plan.scenarios.find( ( sc ) => sc.id === row.id ).debrief;
			console.log( `- ${ r.id } (${ row.id }): "${ r.debrief.answer }" (sure ${ r.debrief.confidence }/5). Right if: ${ d.note || d.answers?.join( ' / ' ) || '?' }` );
		}
	}
}

/** Picks, per scenario, the pair that shows the difference best, and cuts it. */
async function clips() {
	const data = readJson( path.join( root, 'summary.json' ) );
	const [ A, B ] = Object.keys( data.plan.sides );
	const outDir = path.join( root, 'clips' );
	fs.mkdirSync( outDir, { recursive: true } );
	const rank = ( r ) => ( r.pass ? 0 : 1000 ) + ( r.steps || 0 );
	const typical = ( runs ) => [ ...runs ].sort( ( x, y ) => rank( x ) - rank( y ) )[ Math.floor( ( runs.length - 1 ) / 2 ) ];
	let i = 0;
	for ( const row of data.scenarios ) {
		i++;
		const a = typical( row.sides[ A ].runs.filter( ( r ) => r.status !== 'not run' ) );
		const b = typical( row.sides[ B ].runs.filter( ( r ) => r.status !== 'not run' ) );
		if ( ! a || ! b ) {
			continue;
		}
		const file = path.join( outDir, `${ String( i ).padStart( 2, '0' ) }-${ row.id }.mp4` );
		const labels = `${ data.plan.sides[ A ].label }|${ data.plan.sides[ B ].label }`;
		const out = await run( process.execPath, [ path.join( ENGINE, 'clips.mjs' ), 'pair', path.join( root, 'runs', a.id ), path.join( root, 'runs', b.id ), '--out', file, '--labels', labels ] );
		console.log( out.trim() + `  (${ a.id } vs ${ b.id })` );
	}
}

const commands = { new: create, up, preflight, wait, down, summary, clips };
if ( ! commands[ command ] ) {
	die( 'usage: runs.mjs new|up|preflight|wait|down|summary|clips --root <dir> …' );
}
Promise.resolve().then( commands[ command ] ).catch( ( e ) => die( e.message ) );
