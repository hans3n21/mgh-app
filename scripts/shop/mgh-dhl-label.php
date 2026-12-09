<?php
/**
 * MGH App: DHL-Label aus der Lager-App erstellen
 * ------------------------------------------------
 * Fuer das Plugin "DHL Shipping Germany for WooCommerce". Die App ruft damit
 * dieselben Funktionen auf, die das Plugin bei "Etikett erstellen" nutzt;
 * am Plugin selbst wird nichts geaendert.
 *
 * Einbau: WordPress → Snippets → Neu hinzufuegen → Typ "PHP", Inhalt ab der
 * naechsten Zeile nach diesem Kommentar einfuegen (ohne das "<?php" oben),
 * "Ueberall ausfuehren", speichern und aktivieren.
 *
 * Routen (angemeldet wird ueber den WooCommerce-API-Schluessel der App, der
 * Schluessel braucht Lese- und Schreibrechte; der Namespace beginnt mit
 * "wc-", damit WooCommerce den Schluessel hier annimmt):
 *   GET  /wp-json/wc-mgh/v1/dhl/<id>        Label-Stand, Paketarten, Vorgaben
 *   POST /wp-json/wc-mgh/v1/dhl/<id>/label  {"product":"V01PAK","weight":2} → Label erstellen
 *   GET  /wp-json/wc-mgh/v1/dhl/<id>/pdf    Label als PDF (base64)
 *
 * Mit dem Label setzt das Plugin die Bestellung wie gewohnt auf
 * "Abgeschlossen" (Einstellung im Plugin), der Kunde bekommt die Versandmail.
 */

add_action( 'rest_api_init', function () {
	$can    = function () {
		return current_user_can( 'edit_shop_orders' );
	};
	$id_arg = array(
		'id' => array(
			'validate_callback' => function ( $v ) {
				return is_numeric( $v ) && (int) $v > 0;
			},
		),
	);

	register_rest_route( 'wc-mgh/v1', '/dhl/(?P<id>\d+)', array(
		'methods'             => 'GET',
		'permission_callback' => $can,
		'args'                => $id_arg,
		'callback'            => function ( WP_REST_Request $r ) {
			return mgh_dhl_state( (int) $r['id'] );
		},
	) );

	register_rest_route( 'wc-mgh/v1', '/dhl/(?P<id>\d+)/label', array(
		'methods'             => 'POST',
		'permission_callback' => $can,
		'args'                => $id_arg,
		'callback'            => 'mgh_dhl_create_label',
	) );

	register_rest_route( 'wc-mgh/v1', '/dhl/(?P<id>\d+)/pdf', array(
		'methods'             => 'GET',
		'permission_callback' => $can,
		'args'                => $id_arg,
		'callback'            => 'mgh_dhl_label_pdf',
	) );
} );

/** Bestellungs-Teil des DHL-Plugins oder WP_Error. */
function mgh_dhl_handler() {
	if ( ! function_exists( 'PR_DHL' ) ) {
		return new WP_Error( 'mgh_dhl_missing', 'Das DHL-Plugin ist nicht aktiv.', array( 'status' => 500 ) );
	}
	$handler = PR_DHL()->get_pr_dhl_wc_order();
	if ( ! $handler ) {
		return new WP_Error( 'mgh_dhl_missing', 'Das DHL-Plugin ist nicht eingerichtet.', array( 'status' => 500 ) );
	}
	return $handler;
}

/** Ruft eine geschuetzte Methode des Plugins auf (z. B. das Gewicht berechnen). */
function mgh_dhl_call( $obj, $method, ...$args ) {
	$fn = function () use ( $method, $args ) {
		return $this->$method( ...$args );
	};
	return Closure::bind( $fn, $obj, get_class( $obj ) )();
}

function mgh_dhl_label_file( $tracking ) {
	if ( empty( $tracking['label_path'] ) ) {
		return '';
	}
	$path = PR_DHL()->resolve_label_file_path( $tracking['label_path'] );
	return ( $path && file_exists( $path ) ) ? $path : '';
}

function mgh_dhl_state( $id ) {
	$order = wc_get_order( $id );
	if ( ! $order ) {
		return new WP_Error( 'mgh_not_found', 'Bestellung nicht gefunden.', array( 'status' => 404 ) );
	}
	$handler = mgh_dhl_handler();
	if ( is_wp_error( $handler ) ) {
		return $handler;
	}

	try {
		$dhl      = PR_DHL()->get_dhl_factory();
		$country  = $order->get_shipping_country() ? $order->get_shipping_country() : $order->get_billing_country();
		$domestic = PR_DHL()->is_shipping_domestic( $country );
		$settings = PR_DHL()->get_shipping_dhl_settings();
		$list     = $domestic ? $dhl->get_dhl_products_domestic() : $dhl->get_dhl_products_international();
	} catch ( Throwable $e ) {
		return new WP_Error( 'mgh_dhl_error', $e->getMessage(), array( 'status' => 500 ) );
	}

	$products = array();
	foreach ( (array) $list as $code => $name ) {
		$products[] = array( 'id' => (string) $code, 'name' => html_entity_decode( wp_strip_all_tags( $name ) ) );
	}

	$items = $handler->get_dhl_label_items( $id );
	$items = is_array( $items ) ? $items : array();

	$product = ! empty( $items['pr_dhl_product'] ) ? $items['pr_dhl_product'] : '';
	if ( '' === $product ) {
		$key     = $domestic ? 'dhl_default_product_dom' : 'dhl_default_product_int';
		$product = isset( $settings[ $key ] ) ? $settings[ $key ] : '';
	}

	if ( isset( $items['pr_dhl_weight'] ) && '' !== $items['pr_dhl_weight'] ) {
		$weight = (float) $items['pr_dhl_weight'];
	} else {
		try {
			$weight = (float) mgh_dhl_call( $handler, 'calculate_order_weight', $id );
		} catch ( Throwable $e ) {
			$weight = 0;
		}
	}

	$tracking = $handler->get_dhl_label_tracking( $id );
	$label    = null;
	if ( ! empty( $tracking ) ) {
		$numbers = isset( $tracking['tracking_number'] ) ? (array) $tracking['tracking_number'] : array();
		$label   = array(
			'tracking' => implode( ', ', array_filter( $numbers ) ),
			'hasPdf'   => '' !== mgh_dhl_label_file( $tracking ),
		);
	}

	return array(
		'orderStatus' => $order->get_status(),
		'domestic'    => (bool) $domestic,
		'country'     => $country,
		'products'    => $products,
		'product'     => (string) $product,
		'weight'      => $weight,
		'weightUnit'  => get_option( 'woocommerce_weight_unit' ),
		'label'       => $label,
	);
}

function mgh_dhl_create_label( WP_REST_Request $r ) {
	$id    = (int) $r['id'];
	$state = mgh_dhl_state( $id );
	if ( is_wp_error( $state ) ) {
		return $state;
	}
	if ( ! empty( $state['label'] ) ) {
		$state['created'] = false; // gibt es schon: nicht doppelt bei DHL bestellen
		return $state;
	}

	$product = sanitize_text_field( (string) $r->get_param( 'product' ) );
	$weight  = (float) $r->get_param( 'weight' );
	if ( ! in_array( $product, wp_list_pluck( $state['products'], 'id' ), true ) ) {
		return new WP_Error( 'mgh_bad_product', 'Unbekannte Paketart.', array( 'status' => 400 ) );
	}
	if ( $weight <= 0 || $weight > 1000 ) {
		return new WP_Error( 'mgh_bad_weight', 'Ungültiges Gewicht.', array( 'status' => 400 ) );
	}

	$handler = mgh_dhl_handler();
	$handler->save_dhl_label_items( $id, array(
		'pr_dhl_product' => $product,
		'pr_dhl_weight'  => wc_format_decimal( $weight ),
	) );

	try {
		$messages = $handler->process_bulk_actions( 'pr_dhl_create_labels', array( $id ) );
	} catch ( Throwable $e ) {
		return new WP_Error( 'mgh_dhl_error', $e->getMessage(), array( 'status' => 502 ) );
	}

	$state = mgh_dhl_state( $id );
	if ( is_wp_error( $state ) ) {
		return $state;
	}
	if ( empty( $state['label'] ) ) {
		$errors = array();
		foreach ( (array) $messages as $m ) {
			if ( isset( $m['type'], $m['message'] ) && 'error' === $m['type'] ) {
				$errors[] = wp_strip_all_tags( $m['message'] );
			}
		}
		$text = $errors ? implode( ' ', array_unique( $errors ) ) : 'DHL hat kein Label erstellt.';
		return new WP_Error( 'mgh_dhl_failed', $text, array( 'status' => 502 ) );
	}

	$state['created'] = true;
	return $state;
}

function mgh_dhl_label_pdf( WP_REST_Request $r ) {
	$id      = (int) $r['id'];
	$handler = mgh_dhl_handler();
	if ( is_wp_error( $handler ) ) {
		return $handler;
	}
	$path = mgh_dhl_label_file( $handler->get_dhl_label_tracking( $id ) );
	if ( '' === $path || 'pdf' !== strtolower( pathinfo( $path, PATHINFO_EXTENSION ) ) ) {
		return new WP_Error( 'mgh_no_label', 'Für diese Bestellung gibt es kein Label-PDF.', array( 'status' => 404 ) );
	}
	return array(
		'filename' => basename( $path ),
		'pdf'      => base64_encode( file_get_contents( $path ) ),
	);
}
