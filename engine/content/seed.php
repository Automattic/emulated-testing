<?php
/**
 * Seeds a lived-in demo site: a small furniture and interiors studio.
 *
 * Realistic on purpose. Lorem ipsum hides the rough edges that real content
 * finds: long titles, a post without an image, a draft, a pending comment,
 * pages that run longer than one screen.
 *
 * Runs once, inside WordPress, from the base-site blueprint. Images come from
 * the Ipsum theme's own assets folder.
 */

require_once 'wordpress/wp-load.php';
require_once ABSPATH . 'wp-admin/includes/image.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/media.php';
require_once ABSPATH . 'wp-admin/includes/taxonomy.php';

if ( get_option( 'emulated_testing_seeded' ) ) {
	return;
}

// installTheme activates a copy named after its source URL; use the real folder.
if ( wp_get_theme( 'ipsum' )->exists() ) {
	switch_theme( 'ipsum' );
}

// WordPress's own sample content.
wp_delete_post( 1, true );
wp_delete_post( 2, true );

// People.
$maren = 1;
wp_update_user(
	array(
		'ID'           => $maren,
		'first_name'   => 'Maren',
		'last_name'    => 'Halden',
		'display_name' => 'Maren Halden',
		'nickname'     => 'Maren',
		'user_email'   => 'maren@example.com',
		'description'  => 'Maren founded the studio in 2014 after ten years building boats.',
	)
);
$jonas = wp_insert_user(
	array(
		'user_login'   => 'jonas',
		'user_pass'    => wp_generate_password( 24 ),
		'user_email'   => 'jonas@example.com',
		'first_name'   => 'Jonas',
		'last_name'    => 'Brekke',
		'display_name' => 'Jonas Brekke',
		'role'         => 'editor',
	)
);

// Images, imported once from the theme.
function emulated_testing_image( $file, $alt ) {
	$path = get_theme_root() . '/ipsum/assets/images/' . $file;
	if ( ! file_exists( $path ) ) {
		return 0;
	}
	$upload = wp_upload_bits( $file, null, file_get_contents( $path ) );
	if ( ! empty( $upload['error'] ) ) {
		return 0;
	}
	$id = wp_insert_attachment(
		array(
			'post_mime_type' => 'image/webp',
			'post_title'     => $alt,
			'post_status'    => 'inherit',
		),
		$upload['file']
	);
	$meta = wp_generate_attachment_metadata( $id, $upload['file'] );
	if ( $meta ) {
		wp_update_attachment_metadata( $id, $meta );
	}
	update_post_meta( $id, '_wp_attachment_image_alt', $alt );
	return $id;
}

$img = array(
	'facade'   => emulated_testing_image( 'ipsum-facade.webp', 'The showroom on Strandgata, early morning' ),
	'stair'    => emulated_testing_image( 'ipsum-staircase.webp', 'Oak staircase in the Kessler house' ),
	'lamp'     => emulated_testing_image( 'ipsum-pendant-lamp.webp', 'A spun-aluminium pendant lamp over a dining table' ),
	'closeup'  => emulated_testing_image( 'ipsum-studio-closeup.webp', 'Hand-sanded ash, close up' ),
	'table'    => emulated_testing_image( 'ipsum-metal-table.webp', 'The Tafel table in powder-coated steel' ),
	'chair'    => emulated_testing_image( 'ipsum-monobloc.webp', 'A moulded chair on the workshop floor' ),
	'capital'  => emulated_testing_image( 'ipsum-capital.webp', 'A carved stone capital at the stone yard' ),
	'sculpt'   => emulated_testing_image( 'ipsum-sculpture.webp', 'Halden & Moss mark' ),
	'fan'      => emulated_testing_image( 'ipsum-desk-fan.webp', 'A vintage desk fan on the workbench' ),
	'portrait' => emulated_testing_image( 'ipsum-portrait-editorial.webp', 'Maren Halden in the workshop' ),
);

function emulated_testing_image_block( $id, $caption = '' ) {
	if ( ! $id ) {
		return '';
	}
	// Relative, so the content survives each run site getting its own port.
	$url = wp_make_link_relative( wp_get_attachment_url( $id ) );
	$alt = esc_attr( get_post_meta( $id, '_wp_attachment_image_alt', true ) );
	$cap = $caption ? '<figcaption class="wp-element-caption">' . esc_html( $caption ) . '</figcaption>' : '';
	return "<!-- wp:image {\"id\":$id,\"sizeSlug\":\"large\"} -->\n<figure class=\"wp-block-image size-large\"><img src=\"$url\" alt=\"$alt\" class=\"wp-image-$id\"/>$cap</figure>\n<!-- /wp:image -->\n\n";
}

function p( $text ) {
	return "<!-- wp:paragraph -->\n<p>$text</p>\n<!-- /wp:paragraph -->\n\n";
}
function h( $text, $level = 2 ) {
	$attr = 2 === $level ? '' : " {\"level\":$level}";
	return "<!-- wp:heading$attr -->\n<h$level class=\"wp-block-heading\">$text</h$level>\n<!-- /wp:heading -->\n\n";
}
function ul( $items ) {
	$li = '';
	foreach ( $items as $item ) {
		$li .= "<!-- wp:list-item -->\n<li>$item</li>\n<!-- /wp:list-item -->\n";
	}
	return "<!-- wp:list -->\n<ul class=\"wp-block-list\">$li</ul>\n<!-- /wp:list -->\n\n";
}
function quote( $text, $cite ) {
	return "<!-- wp:quote -->\n<blockquote class=\"wp-block-quote\"><!-- wp:paragraph -->\n<p>$text</p>\n<!-- /wp:paragraph --><cite>$cite</cite></blockquote>\n<!-- /wp:quote -->\n\n";
}
function button( $label, $url ) {
	return "<!-- wp:buttons -->\n<div class=\"wp-block-buttons\"><!-- wp:button -->\n<div class=\"wp-block-button\"><a class=\"wp-block-button__link wp-element-button\" href=\"$url\">$label</a></div>\n<!-- /wp:button --></div>\n<!-- /wp:buttons -->\n\n";
}

// Site identity.
update_option( 'blogname', 'Halden & Moss' );
update_option( 'blogdescription', 'Furniture and interiors, made slowly' );
update_option( 'timezone_string', 'Europe/Oslo' );
update_option( 'date_format', 'j F Y' );
if ( $img['sculpt'] ) {
	update_option( 'site_logo', $img['sculpt'] );
	update_option( 'site_icon', $img['sculpt'] );
}
update_option( 'permalink_structure', '/%postname%/' );

// Categories.
$cat_notes     = wp_create_category( 'Studio notes' );
$cat_projects  = wp_create_category( 'Projects' );
$cat_materials = wp_create_category( 'Materials' );
wp_update_term( 1, 'category', array( 'name' => 'News', 'slug' => 'news' ) );

// Pages.
function emulated_testing_page( $title, $content, $args = array() ) {
	return wp_insert_post(
		array_merge(
			array(
				'post_type'    => 'page',
				'post_status'  => 'publish',
				'post_title'   => $title,
				'post_content' => $content,
				'post_author'  => 1,
			),
			$args
		)
	);
}

$about = emulated_testing_page(
	'About the studio',
	emulated_testing_image_block( $img['portrait'] )
	. p( 'Halden &amp; Moss is a workshop of four people on the harbour in Stavern. We design and build furniture for homes, small offices and the occasional boat, and we help people furnish rooms they intend to keep for a long time.' )
	. p( 'Maren Halden started the studio in 2014 after a decade building wooden boats. Ilse Moss joined two years later from an architecture practice in Bergen, and brought with her an unreasonable number of opinions about door handles.' )
	. h( 'How we work' )
	. p( 'Most of what we make is commissioned. A project usually starts with a visit, a measuring tape and a lot of coffee, and ends three to five months later with a delivery van and a slightly nervous client. In between we send drawings, samples of timber and finish, and photographs from the bench.' )
	. ul( array( 'Solid timber, mostly ash, oak and birch from within 300 km', 'Oil and soap finishes we can repair, not lacquer we have to strip', 'Joinery first, screws where they earn their place', 'A ten-year repair promise on everything we build' ) )
	. h( 'The people' )
	. p( '<strong>Maren Halden</strong>, founder and joiner. <strong>Ilse Moss</strong>, interiors and drawings. <strong>Jonas Brekke</strong>, workshop and the journal. <strong>Per Aasen</strong>, metalwork, Tuesdays to Thursdays.' )
);

$work = emulated_testing_page(
	'Work',
	p( 'A selection of recent commissions. Each one has a longer write-up in the journal.' )
	. h( 'Kessler house, Larvik' )
	. emulated_testing_image_block( $img['stair'], 'An oak staircase with a hand-shaped rail, 2025.' )
	. p( 'A staircase, two built-in benches and a hallway wardrobe for a family of five and a very large dog.' )
	. h( 'Tafel table' )
	. emulated_testing_image_block( $img['table'] )
	. p( 'Our first piece in steel: a dining table for twelve, made with Per in the forge next door.' )
	. h( 'Café Fyr, Stavern' )
	. p( 'Bar, banquettes and thirty chairs for a café that wanted to feel like a living room. Photographs coming once the paint has dried.' )
);

$services = emulated_testing_page(
	'Services and prices',
	p( 'We take on a small number of commissions each year so that each gets the time it needs. Prices below are a starting point; every project is quoted after a visit.' )
	. h( 'Commissions' )
	. ul( array( 'Dining tables from NOK 38,000', 'Chairs from NOK 9,500 each, minimum order of four', 'Built-in shelving and wardrobes from NOK 22,000 per metre', 'Staircases by quotation' ) )
	. h( 'Interiors' )
	. p( 'Ilse can help you plan a room or a whole house: layout, lighting, colour and the pieces we do not make ourselves. Consultations are NOK 1,800 per hour, deducted from any commission that follows.' )
	. h( 'Repairs' )
	. p( 'We repair anything we have made, free for ten years. We are also happy to look at good furniture made by other people; bring a photograph to the showroom.' )
	. button( 'Ask about a commission', '/contact/' )
);

$visit = emulated_testing_page(
	'Visit the showroom',
	emulated_testing_image_block( $img['facade'], 'Strandgata 14, the green door.' )
	. p( 'The showroom is at Strandgata 14, a two-minute walk from the harbour. You can sit on everything.' )
	. h( 'Opening hours' )
	. ul( array( 'Tuesday to Friday, 10:00 to 17:00', 'Thursday open late until 20:00 in December', 'Saturday, 11:00 to 15:00', 'Sunday and Monday closed, or by appointment' ) )
	. h( 'Getting here' )
	. p( 'Bus 01 from Larvik stops at Stavern torg. There are four parking spaces behind the building; the code for the gate is on the sign.' )
);

$contact = emulated_testing_page(
	'Contact',
	p( 'Write to <a href="mailto:hello@haldenmoss.example">hello@haldenmoss.example</a> or call +47 33 19 40 12 between 9 and 16 on weekdays. We answer every message within two working days, usually sooner.' )
	. p( 'For a commission, it helps to send a few photographs of the room and rough measurements. Do not worry about getting them exactly right; we will come and measure anyway.' )
);

$faq = emulated_testing_page(
	'Commissions: questions we are often asked',
	h( 'How long does a commission take?', 3 )
	. p( 'Usually three to five months from the first visit to delivery. Timber needs to acclimatise, and so do we.' )
	. h( 'Can I change my mind halfway through?', 3 )
	. p( 'Yes, until we start cutting. After that, it depends on what you want to change and how much of it is already glued.' )
	. h( 'Do you deliver outside Norway?', 3 )
	. p( 'We have delivered to Sweden, Denmark and once, memorably, to a houseboat in Amsterdam. Shipping is quoted separately.' ),
	array( 'post_parent' => $services )
);

emulated_testing_page(
	'Spring open studio',
	p( 'Notes for the open studio weekend. Not ready to publish: waiting on dates from the harbour office.' ),
	array( 'post_status' => 'draft' )
);

// Posts.
function emulated_testing_post( $title, $content, $cats, $days_ago, $args = array() ) {
	$date = gmdate( 'Y-m-d H:i:s', time() - $days_ago * DAY_IN_SECONDS - wp_rand( 0, 8 ) * HOUR_IN_SECONDS );
	$id   = wp_insert_post(
		array_merge(
			array(
				'post_type'     => 'post',
				'post_status'   => 'publish',
				'post_title'    => $title,
				'post_content'  => $content,
				'post_category' => $cats,
				'post_author'   => 1,
				'post_date'     => get_date_from_gmt( $date ),
				'post_date_gmt' => $date,
			),
			$args
		)
	);
	if ( ! empty( $args['thumbnail'] ) ) {
		set_post_thumbnail( $id, $args['thumbnail'] );
	}
	return $id;
}

emulated_testing_post(
	'Showroom open late on Thursdays in December',
	p( 'From the first Thursday in December until Christmas, the showroom stays open until eight. There will be mulled cider, a fire in the stove and a table of small things made from offcuts: bread boards, trivets, the odd stool.' )
	. p( 'Ilse will be there to talk through any interiors questions, and Maren has promised to stop sanding by six.' ),
	array( 1 ),
	3,
	array( 'thumbnail' => $img['facade'] )
);

emulated_testing_post(
	'A staircase for the Kessler house',
	emulated_testing_image_block( $img['stair'] )
	. p( 'The Kesslers came to us with a staircase that creaked on every step and a hallway that was mostly coats. Eight months later they have neither problem, and we have a new favourite photograph.' )
	. h( 'The brief' )
	. p( 'Fourteen steps in white oak, a rail that children and grandparents could both hold, and somewhere to sit down to take boots off. The dog needed a place to sleep that was not the bottom step.' )
	. h( 'What we made' )
	. ul( array( 'Fourteen treads in quarter-sawn oak, housed into new strings', 'A continuous rail shaped by hand from a single length', 'Two benches with lift-up lids for boots', 'A low cupboard with a cushion on top, now known as the dog house' ) )
	. quote( 'We did not know a staircase could make us happy. It makes us happy.', 'Annette Kessler' )
	. p( 'Thank you to Lars at Vestfold Sag for finding us oak long enough for the rail.' ),
	array( $cat_projects ),
	12,
	array( 'thumbnail' => $img['stair'] )
);

emulated_testing_post(
	'Why we still sand by hand, even though we own three machines that do it faster',
	p( 'A visitor asked last week why Jonas was sanding a tabletop by hand when there is a perfectly good random-orbit sander on the wall behind him. It is a fair question, and the answer is mostly about light.' )
	. emulated_testing_image_block( $img['closeup'], 'Ash after 180 grit, by hand, with the grain.' )
	. p( 'Machines leave a pattern. You cannot see it until the oil goes on and the table is in a room with a low winter sun, and then you cannot stop seeing it. Sanding the last grit by hand, with the grain, takes about forty minutes for a dining table. We think that is a good trade for twenty years of not noticing.' )
	. p( 'We do use the machines for everything up to that last pass. We are stubborn, not daft.' ),
	array( $cat_materials, $cat_notes ),
	26,
	array( 'post_author' => $jonas )
);

emulated_testing_post(
	'Choosing a pendant lamp for a low ceiling',
	emulated_testing_image_block( $img['lamp'] )
	. p( 'Old houses on this coast have low ceilings, and low ceilings make pendant lamps difficult. Hang one too high and it lights the ceiling; too low and someone will walk into it on the way to the fridge.' )
	. h( 'Three rules we use' )
	. ul( array( 'Over a table, the bottom of the shade sits 65 to 75 cm above the tabletop', 'Choose a shade that directs light down, not out', 'If people walk under it, it is not a pendant lamp, it is a hazard' ) )
	. p( 'The lamp in the photograph is spun aluminium from a workshop in Drammen. We are not paid to say so; we just like it.' ),
	array( $cat_notes ),
	41,
	array( 'thumbnail' => $img['lamp'] )
);

emulated_testing_post(
	'Notes on steel: making the Tafel table with Per',
	emulated_testing_image_block( $img['table'] )
	. p( 'We have always been a timber workshop. The Tafel table started as a joke between Maren and Per, who runs the forge next door, about whether we could make something together that neither of us could make alone.' )
	. p( 'The frame is mild steel, bent cold and welded, then powder-coated in a green we argued about for three weeks. The top is a single slab of elm from a tree that came down in a storm in Tjølling.' )
	. h( 'What we learned' )
	. p( 'Steel does not move with the seasons and timber does. The top floats on slotted brackets so that it can grow and shrink without cracking. It took us two prototypes to get that right, and one of them is now the workshop lunch table.' ),
	array( $cat_projects, $cat_materials ),
	63,
	array( 'thumbnail' => $img['table'] )
);

emulated_testing_post(
	'Visiting the stone yard',
	p( 'Not furniture, strictly. Ilse spent a day at a stone yard outside Larvik choosing a worktop for a kitchen we are building, and came back with a hundred photographs of carved capitals from a demolished bank.' )
	. emulated_testing_image_block( $img['capital'] )
	. p( 'Larvikite, the local stone, has a blue shimmer that only shows when the light hits it at an angle. We are trying to work out how to put it in a table without it weighing as much as a car.' ),
	array( $cat_materials ),
	88
);

emulated_testing_post(
	'The chair question',
	p( 'Every furniture maker eventually has to make a chair, and every one of them says the same thing afterwards: never again. We are on our fourth prototype.' )
	. p( 'This one stacks, which the café wanted, and does not look like it stacks, which we wanted. The back is steam-bent ash. The seat is still wrong by about eight millimetres, and you can feel it after twenty minutes.' )
	. p( 'More when it is right.' ),
	array( $cat_notes ),
	104,
	array( 'thumbnail' => $img['chair'] )
);

emulated_testing_post(
	'Ten years of repairs',
	p( 'In 2014 we promised to repair anything we make for ten years. This year the first pieces ran out of that promise, so we decided to extend it to forever. So far we have repaired 31 pieces, most of them chairs, three of them because of dogs.' ),
	array( 1 ),
	140
);

emulated_testing_post(
	'Winter opening hours',
	p( 'Draft: confirm with Ilse before publishing. Closed 23 December to 6 January.' ),
	array( 1 ),
	0,
	array( 'post_status' => 'draft' )
);

// Comments: two approved, one waiting.
$kessler = get_page_by_path( 'a-staircase-for-the-kessler-house', OBJECT, 'post' );
if ( $kessler ) {
	wp_insert_comment( array( 'comment_post_ID' => $kessler->ID, 'comment_author' => 'Hanne Lie', 'comment_content' => 'Beautiful work. Do you make rails on their own, for an existing staircase?', 'comment_approved' => 1 ) );
	wp_insert_comment( array( 'comment_post_ID' => $kessler->ID, 'comment_author' => 'Maren Halden', 'user_id' => 1, 'comment_content' => 'We do, Hanne. Send us a photograph and we can give you a rough idea.', 'comment_approved' => 1 ) );
}
$lamp = get_page_by_path( 'choosing-a-pendant-lamp-for-a-low-ceiling', OBJECT, 'post' );
if ( $lamp ) {
	wp_insert_comment( array( 'comment_post_ID' => $lamp->ID, 'comment_author' => 'Tor E.', 'comment_content' => 'What about over a kitchen island? Same height?', 'comment_approved' => 0 ) );
}

// Navigation: the header menu.
$links = '';
foreach ( array( $work, $services, $about, $visit, $contact ) as $page_id ) {
	$page   = get_post( $page_id );
	$label  = esc_html( $page->post_title === 'About the studio' ? 'About' : ( $page->post_title === 'Services and prices' ? 'Services' : $page->post_title ) );
	$url    = esc_url( get_permalink( $page_id ) );
	$links .= "<!-- wp:navigation-link {\"label\":\"$label\",\"type\":\"page\",\"id\":$page_id,\"url\":\"$url\",\"kind\":\"post-type\"} /-->";
}
wp_insert_post(
	array(
		'post_type'    => 'wp_navigation',
		'post_status'  => 'publish',
		'post_title'   => 'Header menu',
		'post_content' => $links,
	)
);

// The admin is a real person, not a first visit: no welcome guides.
update_user_meta(
	1,
	'wp_persisted_preferences',
	array(
		'core'           => array( 'welcomeGuide' => false, 'enableChoosePatternModal' => false ),
		'core/edit-post' => array( 'welcomeGuide' => false, 'welcomeGuideTemplate' => false ),
		'core/edit-site' => array( 'welcomeGuide' => false, 'welcomeGuidePage' => false, 'welcomeGuideTemplate' => false, 'welcomeGuideStyles' => false ),
		'_modified'      => gmdate( 'c' ),
	)
);

update_user_meta( 1, 'show_welcome_panel', 0 );

flush_rewrite_rules();
update_option( 'emulated_testing_seeded', 1 );
echo 'seeded';
