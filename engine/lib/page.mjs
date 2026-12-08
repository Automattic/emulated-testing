/**
 * Reading a page the way a person does: wait until it stops changing, then
 * look. Shared by the run browser and the preflight.
 */

const inflight = new WeakMap();

/**
 * Starts counting the requests a page is waiting on. Playwright's own
 * "network idle" never comes in the site editor: some of its fetches never
 * report finishing, though their response arrived long ago, and `blob:`
 * scripts never get a response at all. So a request counts as done once its
 * response arrives, and `blob:` and `data:` requests don't count. A slow
 * server (many sites at once) still keeps the page busy for as long as it takes.
 *
 * @param {import('playwright').Page} page
 */
export function watchNetwork( page ) {
	const open = new Map();
	inflight.set( page, open );
	page.on( 'request', ( r ) => {
		if ( ! /^(blob|data):/.test( r.url() ) ) {
			open.set( r, Date.now() );
		}
	} );
	page.on( 'response', ( res ) => open.delete( res.request() ) );
	for ( const done of [ 'requestfinished', 'requestfailed' ] ) {
		page.on( done, ( r ) => open.delete( r ) );
	}
}

/**
 * Waits until no request has been waiting for a response for `quietMs`, up to
 * `timeout`. A request waiting longer than `longMs` is taken for a long poll
 * or a stream and no longer counts.
 */
async function networkQuiet( page, { quietMs = 400, longMs = 30000, timeout = 5000 } = {} ) {
	const open = inflight.get( page );
	if ( ! open ) {
		await page.waitForLoadState( 'networkidle', { timeout } ).catch( () => {} );
		return;
	}
	const end = Date.now() + timeout;
	let quietSince = null;
	while ( Date.now() < end ) {
		const now = Date.now();
		const busy = [ ...open.values() ].some( ( t ) => now - t < longMs );
		if ( busy ) {
			quietSince = null;
		} else if ( quietSince === null ) {
			quietSince = now;
		} else if ( now - quietSince >= quietMs ) {
			return;
		}
		await page.waitForTimeout( 50 );
	}
}

/**
 * Whether something is visible in the page or any of its frames (an editor
 * canvas is often an iframe).
 *
 * @param {import('playwright').Page} page
 * @param {{ text?: string, selector?: string }} what
 */
export async function visible( page, { text, selector } ) {
	for ( const frame of page.frames() ) {
		try {
			let loc = selector ? frame.locator( selector ) : frame.getByText( text, { exact: false } );
			if ( selector && text ) {
				loc = loc.filter( { hasText: text } );
			}
			if ( ( await loc.filter( { visible: true } ).count() ) > 0 ) {
				return true;
			}
		} catch {
			// A frame that navigated away mid-check simply doesn't count.
		}
	}
	return false;
}

/** Waits until `what` is visible, up to `timeout` ms. Returns whether it appeared. */
export async function waitVisible( page, what, timeout = 15000 ) {
	const end = Date.now() + timeout;
	while ( Date.now() < end ) {
		if ( await visible( page, what ) ) {
			return true;
		}
		await page.waitForTimeout( 250 );
	}
	return false;
}

/**
 * Waits until three screenshots in a row match, so a page that is still
 * loading, laying out or animating isn't shown half-done. The caret is hidden
 * in screenshots, so a blinking cursor doesn't count as change. Returns false
 * if the page was still changing when `timeout` ran out.
 *
 * With `notBlank`, a nearly empty screen doesn't count as settled either: an
 * app that has loaded its frame but not yet drawn anything holds still too.
 * A nearly empty screenshot compresses to almost nothing (about 0.011 bytes a
 * pixel for an admin bar on white, against 0.028 and up for any real screen).
 */
export async function stable( page, { timeout = 4000, interval = 200, notBlank = false } = {} ) {
	const end = Date.now() + timeout;
	const { width = 1280, height = 800 } = page.viewportSize() || {};
	const blankBelow = notBlank ? width * height * 0.016 : 0;
	let last = null;
	let same = 0;
	while ( Date.now() < end ) {
		const frame = await page.screenshot( { caret: 'hide' } ).catch( () => null );
		if ( frame && frame.length < blankBelow ) {
			same = 0;
		} else if ( frame && last && frame.equals( last ) ) {
			if ( ++same >= 2 ) {
				return true;
			}
		} else {
			same = 0;
		}
		last = frame;
		await page.waitForTimeout( interval );
	}
	return false;
}

/**
 * Settles the page after an action: lets a navigation start, waits for it to
 * load and the network to go quiet, waits for `readyWhen` after a navigation,
 * then waits for the screen to stop changing.
 *
 * @param {import('playwright').Page} page
 * @param {{ before?: string|null, opened?: boolean, readyWhen?: { text?: string, selector?: string } }} options
 *   before: the URL before a click or key that may navigate; opened: this was the first load.
 * @return {Promise<{ stable: boolean, ready: boolean|null }>}
 */
export async function settle( page, { before = null, opened = false, readyWhen = null } = {} ) {
	if ( before ) {
		await page.waitForURL( ( u ) => u.href !== before, { timeout: 1500, waitUntil: 'commit' } ).catch( () => {} );
	}
	await page.waitForLoadState( 'domcontentloaded', { timeout: 20000 } ).catch( () => {} );
	// After a page load, give the app longer to fetch what it needs: with many
	// sites running at once, the site editor can take half a minute.
	await networkQuiet( page, { timeout: opened || ( before && page.url() !== before ) ? 30000 : 8000 } );
	const navigated = opened || Boolean( before && page.url() !== before );
	let ready = null;
	if ( readyWhen && navigated ) {
		ready = await waitVisible( page, readyWhen );
	}
	// After a page load, wait longer, and for something to be drawn.
	return { stable: await stable( page, navigated ? { timeout: 10000, notBlank: true } : {} ), ready };
}

/** A page URL as a plan writes it: path, query and hash, decoded. */
export function relativeUrl( href ) {
	const u = new URL( href );
	const rel = u.pathname + u.search + u.hash;
	try {
		return decodeURIComponent( rel );
	} catch {
		return rel;
	}
}

/**
 * Whether a run has reached its milestone. Every part given must hold: a URL
 * pattern (a regular expression, matched against the decoded relative URL),
 * visible text and/or a selector, and a PHP check on the run's site.
 *
 * @param {import('playwright').Page} page
 * @param {{ url?: string, text?: string, selector?: string, check?: string }} milestone
 * @param {string|null} siteUrl the run's site, for a PHP check (none on hosted sides)
 */
export async function reached( page, milestone, siteUrl ) {
	if ( milestone.url && ! new RegExp( milestone.url ).test( relativeUrl( page.url() ) ) ) {
		return false;
	}
	if ( ( milestone.text || milestone.selector ) && ! ( await visible( page, milestone ) ) ) {
		return false;
	}
	if ( milestone.check && siteUrl ) {
		const route = `/emulated-testing/v1/check/${ milestone.check }`;
		const res = await fetch( `${ siteUrl }/?rest_route=${ encodeURIComponent( route ) }`, {
			headers: { cookie: 'playground_auto_login_already_happened=1' },
		} ).catch( () => null );
		const out = res ? await res.json().catch( () => null ) : null;
		if ( ! out?.pass ) {
			return false;
		}
	}
	return true;
}
