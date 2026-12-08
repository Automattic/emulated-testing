<?php
/**
 * Plugin Name: Emulated testing checks
 * Description: Lets the Emulated testing engine read a throwaway test site's state, so a run's success is checked, not taken from the agent's word.
 *
 * Only ever installed on disposable local Playground sites the engine creates.
 */

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'emulated-testing/v1',
			'/state',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'callback'            => 'emulated_testing_state',
			)
		);
		register_rest_route(
			'emulated-testing/v1',
			'/check/(?P<name>[a-z0-9-]+)',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'callback'            => function ( $request ) {
					$file = WP_CONTENT_DIR . '/emulated-testing-checks/' . $request['name'] . '.php';
					if ( ! file_exists( $file ) ) {
						return new WP_Error( 'no_check', 'No such check.', array( 'status' => 404 ) );
					}
					// Setup runs as a person would make the content: as a user, an
					// administrator unless the plan names one (`as`, a login).
					$as = (string) $request->get_param( 'as' );
					if ( '' !== $as || str_ends_with( $request['name'], '-setup' ) ) {
						$users = emulated_testing_users( '' !== $as ? $as : 'administrator' );
						if ( ! $users ) {
							return new WP_Error( 'no_user', 'No such user: ' . $as, array( 'status' => 400 ) );
						}
						wp_set_current_user( $users[0]->ID );
					}
					$result = include $file;
					return is_array( $result ) ? $result : array( 'pass' => (bool) $result );
				},
			)
		);
	}
);

function emulated_testing_state() {
	$title = function ( $id ) {
		return $id ? get_the_title( $id ) : null;
	};
	$recent = get_posts(
		array(
			'post_type'      => 'any',
			'post_status'    => array( 'publish', 'draft', 'pending', 'future', 'private', 'trash' ),
			'orderby'        => 'modified',
			'order'          => 'DESC',
			'posts_per_page' => 12,
		)
	);
	$site_posts = get_posts(
		array(
			'post_type'      => array( 'wp_template', 'wp_template_part', 'wp_global_styles', 'wp_navigation', 'wp_block' ),
			'post_status'    => 'any',
			'orderby'        => 'modified',
			'order'          => 'DESC',
			'posts_per_page' => 12,
		)
	);
	$row = function ( $p ) {
		return array(
			'id'       => $p->ID,
			'type'     => $p->post_type,
			'title'    => $p->post_title,
			'slug'     => $p->post_name,
			'status'   => $p->post_status,
			'modified' => $p->post_modified_gmt,
			'parent'   => $p->post_parent,
			'length'   => strlen( $p->post_content ),
		);
	};
	return array(
		'options' => array(
			'blogname'        => get_option( 'blogname' ),
			'blogdescription' => get_option( 'blogdescription' ),
			'show_on_front'   => get_option( 'show_on_front' ),
			'page_on_front'   => $title( (int) get_option( 'page_on_front' ) ),
			'page_for_posts'  => $title( (int) get_option( 'page_for_posts' ) ),
			'posts_per_page'  => get_option( 'posts_per_page' ),
			'site_logo'       => get_option( 'site_logo' ),
			'site_icon'       => get_option( 'site_icon' ),
			'stylesheet'      => get_option( 'stylesheet' ),
		),
		'recent'     => array_map( $row, $recent ),
		'site'       => array_map( $row, $site_posts ),
		'comments'   => (array) wp_count_comments(),
		'generated'  => gmdate( 'c' ),
	);
}

/**
 * The users a setup helper acts on: a login, a user ID, or every user with a
 * role (default: every administrator).
 *
 * @param string|int $who A login, a user ID, or a role.
 * @return WP_User[]
 */
function emulated_testing_users( $who = 'administrator' ) {
	if ( is_int( $who ) ) {
		$user = get_user_by( 'id', $who );
		return $user ? array( $user ) : array();
	}
	$user = get_user_by( 'login', $who );
	if ( $user ) {
		return array( $user );
	}
	return get_users(
		array(
			'role'    => $who,
			'orderby' => 'ID',
		)
	);
}

/**
 * Sets an editor preference (the ones the preferences modal and editor
 * toggles keep) for a user or for every user with a role, so a plan can start
 * a run in a known mode without knowing how WordPress stores it.
 *
 *     emulated_testing_set_preference( 'core', 'distractionFree', true );
 *     emulated_testing_set_preference( 'core/edit-post', 'welcomeGuide', false, 'jonas' );
 *
 * @param string     $scope The preference scope, such as 'core' or 'core/edit-post'.
 * @param string     $name  The preference name.
 * @param mixed      $value The value; null removes it.
 * @param string|int $who   A login, a user ID, or a role (default: every administrator).
 * @return int How many users it set.
 */
function emulated_testing_set_preference( $scope, $name, $value, $who = 'administrator' ) {
	global $wpdb;
	$key   = $wpdb->get_blog_prefix() . 'persisted_preferences';
	$users = emulated_testing_users( $who );
	foreach ( $users as $user ) {
		$prefs = get_user_meta( $user->ID, $key, true );
		$prefs = is_array( $prefs ) ? $prefs : array();
		if ( ! isset( $prefs[ $scope ] ) || ! is_array( $prefs[ $scope ] ) ) {
			$prefs[ $scope ] = array();
		}
		if ( null === $value ) {
			unset( $prefs[ $scope ][ $name ] );
		} else {
			$prefs[ $scope ][ $name ] = $value;
		}
		$prefs['_modified'] = gmdate( 'c' );
		update_user_meta( $user->ID, $key, $prefs );
	}
	return count( $users );
}
